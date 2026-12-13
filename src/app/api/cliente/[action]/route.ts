import { randomUUID } from "node:crypto";
import { portalProfiles } from "@/lib/portal-profiles";
import { parsePermissions } from "@/lib/portal-permissions";
import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { NextRequest, NextResponse } from "next/server";
import { parseStringPromise } from "xml2js";
import User from "@/models/User";
import Company from "@/models/CustomerCompany";
import Invoice from "@/models/CustomerInvoice";
import { connectToDatabase } from "@/lib/db";
import { canAccess, clientSession, CLIENT_COOKIE, linkedCompanies, requestedCompany } from "@/lib/client-session";
import { fiscalProfiles } from "@/lib/nfse-access";
import { CustomerEmailError, sendCustomerEmail } from "@/lib/customer-email";
import { customerEmailCredentials, customerEmailStatus, saveCustomerEmailSettings } from "@/lib/customer-email-settings";

type Context = { params: Promise<{ action: string }> };
type Fields = Record<string, unknown>;
const json = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const fail = (error: string, status: number) => json({ error }, status);
const field = (value: unknown) => typeof value === "string" ? value.trim() : "";
const unformat = (value: string) => value.replace(/[.\-/\s]/g, "");
const emailOf = (value: unknown) => field(value).toLowerCase();
const digest = (token: string) => createHash("sha256").update(token).digest("hex");

function validCpf(cpf: string) {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1+$/.test(cpf)) return false;
  return [9, 10].every(length => {
    const sum = [...cpf.slice(0, length)].reduce((total, digit, index) => total + Number(digit) * (length + 1 - index), 0);
    return (sum * 10 % 11) % 10 === Number(cpf[length]);
  });
}

function validKey(key: string) {
  if (!/^\d{44}$/.test(key)) return false;
  const remainder = [...key.slice(0, 43)].reverse()
    .reduce((sum, digit, index) => sum + Number(digit) * (2 + index % 8), 0) % 11;
  return (remainder < 2 ? 0 : 11 - remainder) === Number(key[43]);
}

async function register(values: Fields, notify = true) {
  const fullName = field(values.fullName);
  const cpf = unformat(field(values.cpf));
  const email = emailOf(values.email);
  const requestedCompany = field(values.company);
  if (fullName.length < 3 || fullName.length > 150 || !validCpf(cpf) || email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || requestedCompany.length < 2 || requestedCompany.length > 150) {
    return fail("Confira o nome, CPF, e-mail e empresa.", 400);
  }
  await connectToDatabase();
  await User.init();
  const existing = await User.findOne({ email }).collation({ locale: "en", strength: 2 }).select("email status receiptSentAt");
  const user = existing || await User.findOneAndUpdate({ email }, { $setOnInsert: {
    email, fullName, cpf, requestedCompany, status: "pending", password: "!",
  } }, { upsert: true, new: true, runValidators: true });
  if (notify && user?.status === "pending" && !user.receiptSentAt) {
    await sendCustomerEmail(user.email, "received", "cadastro/" + user.id);
    await User.updateOne({ _id: user._id }, { receiptSentAt: new Date() });
  }
  return json({ message: "Solicitação recebida. Aguarde a análise do cadastro." }, 202);
}

async function activate(values: Fields) {
  const email = emailOf(values.email);
  const temporary = field(values.temporary);
  const password = typeof values.password === "string" ? values.password : "";
  if (!/^[A-Za-z0-9_-]{32}$/.test(temporary) || !email) return fail("Senha temporária inválida ou expirada.", 400);
  if (password.length < 12 || Buffer.byteLength(password, "utf8") > 72 || !/[A-Z]/.test(password) ||
      !/[a-z]/.test(password) || !/\d/.test(password) || !/[^A-Za-z0-9\s]/.test(password) || password === temporary) {
    return fail("Use ao menos 12 caracteres, com maiúscula, minúscula, número e símbolo (até 72 bytes).", 400);
  }
  await connectToDatabase();
  const filter = { email, status: "invited", invitationDigest: digest(temporary) };
  if (!await User.exists({ ...filter, invitationExpiresAt: { $gt: new Date() } })) {
    return fail("Senha temporária inválida ou expirada.", 400);
  }
  const hash = await bcrypt.hash(password, 12);
  const result = await User.updateOne({ ...filter, invitationExpiresAt: { $gt: new Date() } }, {
    $set: { status: "active", password: hash },
    $unset: { invitationDigest: 1, invitationExpiresAt: 1 },
  });
  return result.modifiedCount ? json({ message: "Senha definida. Você já pode entrar." }) : fail("Senha temporária inválida ou expirada.", 400);
}

async function saveCompany(values: Fields) {
  const id = field(values.id);
  const name = field(values.name);
  const cnpjs = [...new Set(typeof values.cnpjs === "string" ? values.cnpjs.split(/[,;\n]+/)
    .map(value => unformat(value).toUpperCase()).filter(Boolean) : [])];
  if (!name || name.length > 150 || (!id && !cnpjs.length) || cnpjs.length > 100 || cnpjs.some(cnpj => !/^[A-Z0-9]{12}\d{2}$/.test(cnpj))) {
    return fail("Informe o nome da empresa e os CNPJs completos, um por linha.", 400);
  }
  await Company.init();
  if (!id) {
    await Company.create({ name, cnpjs, apiEnabled: values.apiEnabled === "on" });
    return json({ message: "Empresa cadastrada." }, 201);
  }
  if (!mongoose.isValidObjectId(id)) return fail("Empresa inválida.", 400);
  const company = await Company.findByIdAndUpdate(id, { name, apiEnabled: values.apiEnabled === "on", ...(cnpjs.length ? { $addToSet: { cnpjs: { $each: cnpjs } } } : {}) });
  return company ? json({ message: "Empresa atualizada." }) : fail("Empresa não encontrada.", 404);
}

async function approve(values: Fields, canAssignProfile: boolean) {
  const id = field(values.userId);
  const companyId = field(values.companyId);
  if (!mongoose.isValidObjectId(id) || !mongoose.isValidObjectId(companyId) || !await Company.exists({ _id: companyId })) {
    return fail("Selecione uma empresa cadastrada.", 400);
  }
  const profileId = field(values.profileId);
  if (values.profileId !== undefined && !canAssignProfile) return fail("Atribuição de perfil sem permissão.", 403);
  if (profileId && !await portalProfiles().findOne({ _id: profileId }, { projection: { _id: 1 } })) {
    return fail("Selecione um perfil válido.", 400);
  }
  if (!await customerEmailCredentials()) {
    return fail("O envio de convites está indisponível. Confira a configuração em Administração → Serviço de e-mail.", 503);
  }
  const temporary = randomBytes(24).toString("base64url");
  const invitationDigest = digest(temporary);
  const user = await User.findOneAndUpdate({ _id: id, status: { $in: ["pending", "invited"] },
    ...(!canAssignProfile ? { accessProfileId: { $exists: false } } : {}) }, {
    $set: { companyId, status: "invited", invitationDigest, invitationExpiresAt: new Date(Date.now() + 86400000),
      ...(profileId ? { accessProfileId: profileId } : {}) },
    ...(values.profileId === "" ? { $unset: { accessProfileId: 1 } } : {}),
  });
  if (!user) return fail("Solicitação não encontrada ou já ativada.", 404);
  try {
    await sendCustomerEmail(user.email, "approved", "ativacao/" + invitationDigest, temporary);
  } catch {
    console.error("Falha no envio de convite da Área do Cliente.");
    return fail("Não foi possível confirmar o envio da senha temporária. Use Reenviar na tela de validação.", 503);
  }
  return json({ message: "Senha temporária enviada." });
}

type NfeInfo = { $?: { Id?: string }; emit?: { CNPJ?: string }; ide?: { mod?: string } };

async function importXml(request: NextRequest, cnpjs: string[]) {
  if (Number(request.headers.get("content-length")) > 2000000) return fail("XML acima do limite de 2 MB.", 413);
  const xml = await request.text();
  if (Buffer.byteLength(xml, "utf8") > 2000000 || /<!\s*(DOCTYPE|ENTITY)/i.test(xml)) return fail("XML inválido ou acima do limite de 2 MB.", 400);
  let info: NfeInfo | undefined;
  try {
    const document = await parseStringPromise(xml, { explicitArray: false }) as
      { nfeProc?: { NFe?: { infNFe?: NfeInfo } }; NFe?: { infNFe?: NfeInfo } } | null;
    info = document?.nfeProc?.NFe?.infNFe ?? document?.NFe?.infNFe;
  } catch {
    return fail("Não foi possível ler o XML.", 400);
  }
  const key = field(info?.$?.Id).match(/^NFe(\d{44})$/)?.[1];
  const issuer = field(info?.emit?.CNPJ);
  if (!key || !validKey(key) || key.slice(6, 20) !== issuer || !["55", "65"].includes(field(info?.ide?.mod)) ||
      key.slice(20, 22) !== info?.ide?.mod) return fail("Informe um XML de NF-e ou NFC-e com chave e emitente válidos.", 400);
  if (!cnpjs.includes(issuer)) return fail("O CNPJ emissor não está vinculado à sua empresa.", 403);
  await Invoice.init();
  await Invoice.updateOne({ issuer, key }, { $setOnInsert: { issuer, key, xml } }, { upsert: true });
  return json({ message: "XML disponível para a empresa.", key });
}

function failed(action: string, error: unknown) {
  if (typeof error === "object" && error && "code" in error && error.code === 11000) {
    return fail("Já existe um cadastro com esses dados.", 409);
  }
  console.error("Falha na Área do Cliente:", action, error instanceof Error ? error.name : "Unknown");
  return fail("Não foi possível concluir a solicitação. Tente novamente.", 503);
}

async function documentCompany(request: NextRequest, session: NonNullable<Awaited<ReturnType<typeof clientSession>>>) {
  const id = requestedCompany(request, session.user);
  if (!id) return null;
  const company = await Company.findById(id).select("cnpjs");
  if (session.admin) return company;
  const ncl = await fiscalProfiles().findOne({ _id: "billing" }, { projection: { issuerCnpj: 1 } });
  return ncl?.issuerCnpj && company?.cnpjs.includes(ncl.issuerCnpj) ? null : company;
}

export async function GET(request: NextRequest, context: Context) {
  const { action } = await context.params;
  try {
    const session = await clientSession(request);
    if (!session) return fail("Entre na Área do Cliente.", 401);
    const { user, admin, permissions } = session;
    if (action === "sessao") {
      const ids = linkedCompanies(user);
      const [companies, ncl] = await Promise.all([
        Company.find({ _id: { $in: ids } }).select("name cnpjs apiEnabled").sort("name").lean(),
        fiscalProfiles().findOne({ _id: "billing" }, { projection: { issuerCnpj: 1 } }),
      ]);
      const accessible = companies
        .map(company => ({ ...company, ncl: !!ncl?.issuerCnpj && company.cnpjs.includes(ncl.issuerCnpj) }))
        .filter(company => admin || !company.ncl);
      return json({ admin, canManageEmail: admin, permissions, companies: accessible, legacyNcl: session.owner && !ids.length,
        name: user.fullName || user.email, linked: accessible.length > 0 });
    }
    if (action === "servico-email") {
      if (!session.admin) return fail("Acesso restrito ao administrador.", 403);
      const settings = await customerEmailStatus();
      return json({ ...settings, editable: session.owner && settings.editable });
    }
    if (action === "administracao") {
      const section = request.nextUrl.searchParams.get("secao");
      const permission = section === "companies" ? "accessCompanies" : section === "users" ? "users" : "profiles";
      if (!admin || !canAccess(session, permission)) return fail("Acesso administrativo indisponível.", 403);
      const [companies, pending, users, fiscal, roles] = await Promise.all([
        Company.find().select("name cnpjs apiEnabled").sort("name").lean(),
        permission === "users" ? User.find({ status: { $in: ["pending", "invited"] } })
          .select("fullName cpf email requestedCompany status companyId accessProfileId").sort("createdAt").lean() : [],
        permission !== "accessCompanies" ? User.find(permission === "users" ? {} : { status: "active" })
          .select("fullName email status companyId companyIds accessProfileId").sort("fullName").lean() : [],
        permission === "profiles" ? fiscalProfiles().find({ _id: /^company:/ }, { projection: { issuerCnpj: 1, enabled: 1 } }).toArray() : [],
        permission === "profiles" || (permission === "users" && canAccess(session, "profiles"))
          ? portalProfiles().find().sort({ name: 1 }).toArray() : [],
      ]);
      return json({ companies, pending, users: users.map(account => ({
        ...account, canLinkCompanies: account.status === "active" || (session.owner && String(account._id) === String(user._id)),
      })), fiscal, roles });
    }
    if (action !== "xml") return fail("Página não encontrada.", 404);
    if (!canAccess(session, "documents")) return fail("Acesso aos XMLs sem permissão.", 403);
    const company = await documentCompany(request, session);
    if (!company) return fail("Sua conta ainda não tem empresa vinculada.", 403);
    const search = request.nextUrl.searchParams.get("chave");
    if (search !== null) {
      const key = unformat(search);
      if (!validKey(key)) return fail("Chave de acesso inválida.", 400);
      const invoice = await Invoice.findOne({ key, issuer: { $in: company.cnpjs } }).select("issuer key xml").lean();
      return invoice ? json({ invoice }) : fail("XML não encontrado para sua empresa.", 404);
    }
    const page = Number(request.nextUrl.searchParams.get("pagina") ?? "1");
    if (!Number.isSafeInteger(page) || page < 1 || page > 10000) return fail("Página inválida.", 400);
    const invoices = await Invoice.find({ issuer: { $in: company.cnpjs } }).select("issuer key").sort({ _id: -1 }).skip((page - 1) * 50).limit(51).lean();
    return json({ invoices: invoices.slice(0, 50), more: invoices.length > 50 });
  } catch (error) {
    return failed(action, error);
  }
}

export async function POST(request: NextRequest, context: Context) {
  const { action } = await context.params;
  try {
    if (action === "sair") {
      const response = json({ message: "Sessão encerrada." });
      response.cookies.delete(CLIENT_COOKIE);
      return response;
    }
    if (action === "cadastro" || action === "ativacao") {
      const values = await request.json().catch(() => null);
      if (!values || typeof values !== "object") return fail("Dados inválidos.", 400);
      return await (action === "cadastro" ? register(values) : activate(values));
    }
    const session = await clientSession(request);
    if (!session) return fail("Entre na Área do Cliente.", 401);
    if (action === "xml") {
      if (!canAccess(session, "documents")) return fail("Acesso aos XMLs sem permissão.", 403);
      if (request.headers.get("content-type")?.split(";")[0] !== "application/xml") return fail("Envie um arquivo XML.", 415);
      const company = await documentCompany(request, session);
      return company ? await importXml(request, company.cnpjs) : fail("Sua conta ainda não tem empresa vinculada.", 403);
    }
    if (!session.admin || request.headers.get("sec-fetch-site") !== "same-origin") return fail("Acesso restrito ao administrador.", 403);
    const values = await request.json().catch(() => null);
    if (!values || typeof values !== "object") return fail("Dados inválidos.", 400);
    if (action === "servico-email" || action === "teste-email") {
      if (action === "teste-email") {
        try {
          await sendCustomerEmail(session.user.email, "test", "teste-email/" + randomUUID());
          return json({ message: "O serviço de e-mail aceitou o envio de teste para o seu endereço." });
        } catch (error) {
          return fail(error instanceof CustomerEmailError ? error.message : "O teste falhou ao comunicar com o serviço de e-mail.", 502);
        }
      }
      if (!session.owner) return fail("Acesso restrito à conta principal.", 403);
      const from = field(values.from);
      const apiKey = field(values.apiKey);
      if (values.provider !== "resend" || from.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(from)
          || (apiKey && !/^re_[A-Za-z0-9_-]{1,250}$/.test(apiKey))) {
        return fail("Confira o remetente e a chave do Resend.", 400);
      }
      const error = await saveCustomerEmailSettings(from, apiKey);
      return error ? fail(error, 400) : json({ message: "Configuração de e-mail salva." });
    }
    if (action === "empresa" && canAccess(session, "accessCompanies")) return await saveCompany(values);
    if (action === "aprovar" && canAccess(session, "users")) return await approve(values, canAccess(session, "profiles"));
    if (action === "criar-usuario" && canAccess(session, "users")) return await register(values, false);
    if (action === "vincular-empresas" && canAccess(session, "users")) {
      const id = field(values.userId);
      if (!mongoose.isValidObjectId(id) || !Array.isArray(values.companyIds) ||
          values.companyIds.some((value: unknown) => typeof value !== "string" || !mongoose.isValidObjectId(value))) {
        return fail("Confira as empresas selecionadas.", 400);
      }
      const ids = [...new Set<string>(values.companyIds)];
      if (await Company.countDocuments({ _id: { $in: ids } }) !== ids.length) return fail("Empresa não encontrada.", 404);
      const filter = session.owner && id === String(session.user._id) ? { _id: id } : { _id: id, status: "active" };
      const result = await User.updateOne(filter, { $set: { companyIds: ids }, $unset: { companyId: 1 } });
      return result.matchedCount ? json({ message: "Vínculos atualizados." }) : fail("Usuário indisponível.", 404);
    }
    if ((action === "perfil-usuario" || action === "atribuir-perfil") && !canAccess(session, "profiles")) {
      return fail("Gestão de perfis sem permissão.", 403);
    }
    if (action === "perfil-usuario") {
      const id = field(values.id);
      const name = field(values.name);
      const scope = values.scope;
      if (scope !== "ncl" && scope !== "company") return fail("Selecione um escopo de acesso.", 400);
      const permissions = parsePermissions(values.permissions, scope);
      if (!name || name.length > 80 || /\p{Cc}/u.test(name) || !permissions) return fail("Confira o nome e as permissões.", 400);
      if (id) {
        const saved = await portalProfiles().updateOne({ _id: id, scope }, { $set: { name, permissions } });
        return saved.matchedCount ? json({ message: "Perfil atualizado." }) : fail("Perfil ou escopo inválido.", 404);
      }
      await portalProfiles().insertOne({ _id: randomUUID(), name, scope, permissions });
      return json({ message: "Perfil criado." }, 201);
    }
    if (action === "atribuir-perfil") {
      const userId = field(values.userId);
      const id = field(values.profileId);
      if (!mongoose.isValidObjectId(userId) || (id && !await portalProfiles().findOne({ _id: id }, { projection: { _id: 1 } }))) {
        return fail("Selecione um usuário e um perfil válidos.", 400);
      }
      const filter = { _id: userId, status: "active" };
      const saved = await User.updateOne(filter, id ? { $set: { accessProfileId: id } } : { $unset: { accessProfileId: 1 } });
      return saved.matchedCount ? json({ message: "Perfil do usuário atualizado." }) : fail("Usuário ativo não encontrado.", 404);
    }
    if (action === "perfil-fiscal") {
      if (!canAccess(session, "profiles")) return fail("Gestão de perfis sem permissão.", 403);
      const companyId = field(values.companyId);
      const issuerCnpj = field(values.issuerCnpj);
      if (!mongoose.isValidObjectId(companyId) || !await Company.exists({ _id: companyId })) {
        return fail("Selecione uma empresa cadastrada.", 400);
      }
      const _id = "company:" + companyId;
      if (!/^\d{14}$/.test(issuerCnpj) || !await Company.exists({ _id: companyId, cnpjs: issuerCnpj })) {
        return fail("Selecione um CNPJ da empresa para a emissão.", 400);
      }
      const ncl = await fiscalProfiles().findOne({ _id: "billing" }, { projection: { issuerCnpj: 1 } });
      if (!ncl?.issuerCnpj || issuerCnpj === ncl.issuerCnpj) return fail("O perfil fiscal da NCL é reservado à administração.", 409);
      const existing = await fiscalProfiles().findOne({ _id }, { projection: { issuerCnpj: 1 } });
      if (existing && existing.issuerCnpj !== issuerCnpj) return fail("Use o CNPJ emissor já vinculado ao perfil.", 409);
      await fiscalProfiles().updateOne({ _id, issuerCnpj }, {
        $set: { enabled: true }, $setOnInsert: { municipalRegistration: "", customers: [] },
      }, { upsert: true });
      return json({ message: "CNPJ emissor da empresa salvo." });
    }
    return fail("Página não encontrada.", 404);
  } catch (error) {
    return failed(action, error);
  }
}
