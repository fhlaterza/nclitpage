import mongoose from "mongoose";
import { parseStringPromise } from "xml2js";
import { NextRequest, NextResponse } from "next/server";
import { canAccess } from "@/lib/client-session";
import { ensureFiscalCompany, fiscalAccess, fiscalProfiles } from "@/lib/nfse-access";
import { businessDate, withFiscalDefaults } from "@/lib/nfse-profile";
import { dps, findCancellation, fiscalEnvironment, gateway, hasUsableCertificate, issuedDocument, settings, validateCertificate, type InvoiceCancellation } from "@/lib/nfse-gateway";
import { renderDanfse } from "@/lib/nfse-pdf";
import { logTransmission } from "@/lib/nfse-transmission-log";

type Record = {
  _id: string;
  customer: string;
  reference: string;
  number: number;
  requestId?: string;
  competence?: string;
  dpsId: string;
  state: "pending" | "rejected" | "issued";
  error?: string;
  accessKey?: string;
  xml?: string;
  cancellation?: InvoiceCancellation;
};

const json = (value: unknown, status = 200) => NextResponse.json(value, {
  status, headers: { "Cache-Control": "no-store" },
});
const fail = (error: string, status: number) => json({ error }, status);
const records = () => mongoose.connection.db!.collection<Record>("nfseIssues");
const billingSettings = fiscalProfiles;
const refPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
const requestIdPattern = /^[A-Za-z0-9_-]{1,80}$/;
const notePrefix = (environment: string, scope: string) => scope ? `tenant:${scope}${environment}:` : `${environment}:`;
const notesIn = (environment: string, scope: string) => ({ $regex: "^" + notePrefix(environment, scope) });

async function matchesDeclaration(document: NonNullable<ReturnType<typeof issuedDocument>>, dpsId: string,
  environment: "test" | "production", issuerCnpj: string) {
  const parsed = await parseStringPromise(document.xml, { explicitArray: false }) as {
    NFSe?: { infNFSe?: { $?: { Id?: string }; DPS?: { infDPS?: {
      $?: { Id?: string }; tpAmb?: string; prest?: { CNPJ?: string };
    } } } };
  };
  const note = parsed.NFSe?.infNFSe;
  const declaration = note?.DPS?.infDPS;
  return note?.$?.Id === "NFS" + document.accessKey && declaration?.$?.Id === dpsId &&
    declaration.tpAmb === (environment === "test" ? "2" : "1") && declaration.prest?.CNPJ === issuerCnpj;
}

export async function GET(request: NextRequest) {
  const access = await fiscalAccess(request, true);
  if (!access) return fail("Acesso fiscal indisponível.", 403);
  const canViewNotes = canAccess(access, "history");
  const canLookup = canAccess(access, "lookup");
  const canCancel = canAccess(access, "cancel");
  const canViewCustomers = canAccess(access, "companies") || canAccess(access, "issue") || canViewNotes || canLookup || canCancel;
  if ((access.token && !canAccess(access, "api")) || (!canViewCustomers && !canAccess(access, "issuer"))) {
    return fail("Consulta fiscal sem permissão.", 403);
  }
  const environment = fiscalEnvironment();
  const format = request.nextUrl.searchParams.get("format");
  if (!format) {
    const certificateValid = environment ? await hasUsableCertificate(environment, access.certificatePrefix, access.issuerCnpj) : false;
    const profile = await billingSettings().findOne({ _id: access.profileId });
    const customers = (canViewCustomers ? profile?.customers ?? [] : []).map(customer => access.admin ? withFiscalDefaults(customer) : customer);
    if (!environment) return json({ environment: null, records: [], customers, issuer: canAccess(access, "issuer") ? profile?.issuerSettings : undefined, issuerCnpj: access.issuerCnpj, issuerReady: Boolean(profile?.issuerSettings), certificateValid });
    const lookupKey = request.nextUrl.searchParams.get("key");
    const requestId = request.nextUrl.searchParams.get("requestId");
    const pageText = request.nextUrl.searchParams.get("page") ?? "0";
    if ((lookupKey !== null && !/^[A-Z0-9]{50}$/.test(lookupKey)) || (requestId !== null && (!access.issuerCnpj || !requestIdPattern.test(requestId))) || !/^\d{1,5}$/.test(pageText)) {
      return fail("Chave ou página inválida.", 400);
    }
    if ((lookupKey && !canLookup && !canCancel) || (requestId && !canLookup && !canViewNotes)) {
      return fail("Consulta fiscal sem permissão.", 403);
    }
    if (!lookupKey && !requestId && !canViewNotes) {
      return json({ environment, records: [], customers, issuer: canAccess(access, "issuer") ? profile?.issuerSettings : undefined,
        issuerCnpj: access.issuerCnpj, issuerReady: Boolean(profile?.issuerSettings), certificateValid });
    }
    const history = await records().find({ _id: notesIn(environment, access.certificatePrefix), ...(lookupKey ? { accessKey: lookupKey } : {}),
      ...(requestId ? { requestId } : {}) }, {
      projection: { customer: 1, reference: 1, state: 1, accessKey: 1, error: 1, requestId: 1, competence: 1,
        "cancellation.code": 1, "cancellation.registeredAt": 1 },
    }).sort({ reference: -1, _id: 1 }).skip(Number(pageText) * 36).limit(37).toArray();
    return json({ environment, records: history.slice(0, 36), customers, issuer: canAccess(access, "issuer") ? profile?.issuerSettings : undefined, issuerCnpj: access.issuerCnpj, issuerReady: Boolean(profile?.issuerSettings), certificateValid, hasMore: history.length > 36 });
  }
  if (!environment) return fail("Ambiente de emissão indisponível.", 503);
  const key = request.nextUrl.searchParams.get("key") ?? "";
  if (!/^[A-Z0-9]{50}$/.test(key) || !["xml", "pdf", "cancellation"].includes(format)) return fail("Formato ou chave inválidos.", 400);
  if (format === "cancellation" ? !canCancel && !canLookup && !canViewNotes : !canLookup && !canViewNotes) {
    return fail("Download fiscal sem permissão.", 403);
  }
  const entry = await records().findOne({ _id: notesIn(environment, access.certificatePrefix), accessKey: key, state: "issued" });
  if (!entry?.xml) return fail("Nota não encontrada.", 404);
  if (format === "cancellation") {
    if (!entry.cancellation) return fail("Evento de cancelamento não encontrado.", 404);
    return new Response(entry.cancellation.xml, { headers: {
      "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "no-store",
      "Content-Disposition": `attachment; filename="cancelamento-${key}.xml"`,
    } });
  }
  try {
    const situation = entry.cancellation?.code === "105102" ? "substituida" : entry.cancellation ? "cancelada" : "valida";
    const body = format === "xml" ? entry.xml : new Uint8Array(await renderDanfse(entry.xml, key, environment, situation));
    return new Response(body, { headers: {
      "Content-Type": format === "xml" ? "application/xml; charset=utf-8" : "application/pdf",
      "Content-Disposition": `attachment; filename="nfse-${key}.${format}"`,
      "Cache-Control": "no-store",
    } });
  } catch {
    return fail("Não foi possível gerar o PDF. O XML autorizado continua disponível.", 502);
  }
}

export async function PATCH(request: NextRequest) {
  const access = await fiscalAccess(request, true);
  if (!access || !canAccess(access, "companies") || (access.token && !canAccess(access, "api"))) {
    return fail("Cadastro fiscal sem permissão.", 403);
  }
  if (!access.token && request.headers.get("sec-fetch-site") !== "same-origin") return fail("Origem da solicitação inválida.", 403);
  const input = await request.json().catch(() => null);
  const field = (name: string) => typeof input?.[name] === "string" ? input[name].trim() as string : "";
  const profileFilter = { _id: access.profileId };
  const cnpj = field("cnpj");
  if (!/^\d{14}$/.test(cnpj)) return fail("Informe um CNPJ de 14 dígitos.", 400);
  if (input?.action === "archive") {
    const result = await billingSettings().updateOne({ ...profileFilter, "customers.cnpj": cnpj }, {
      $set: { "customers.$.inactive": true },
    });
    return result.matchedCount ? json({ saved: true }) : fail("Tomador não encontrado.", 404);
  }
  if (input?.action !== "create" && input?.action !== "update") return fail("Operação inválida.", 400);
  const phone = field("phone").replace(/[\s()+-]/g, "");
  const name = field("name");
  const email = field("email");
  const observations = field("observations").replace(/[\t\r\n]+/g, " ");
  const address = {
    municipalityCode: field("municipalityCode"), postalCode: field("postalCode").replace("-", ""),
    street: field("street"), number: field("number"), complement: field("complement"), district: field("district"),
  };
  const validText = (value: string, min: number, max: number) =>
    value.length >= min && value.length <= max && /^[^\p{Cc}\uFFFE\uFFFF]*$/u.test(value);
  if (!validText(name, 1, 150) || email.length > 80 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) ||
      !validText(observations, 0, 2000) || !/^\d{10,11}$/.test(phone) || !/^\d{7}$/.test(address.municipalityCode) ||
      !/^\d{8}$/.test(address.postalCode) || !validText(address.street, 1, 255) || !validText(address.number, 1, 60) ||
      !validText(address.complement, 0, 156) || !validText(address.district, 1, 60)) {
    return fail("Confira os dados fiscais da empresa.", 400);
  }

  if (input.action === "create") {
    if (access.issuerCnpj) await ensureFiscalCompany(access.profileId, access.issuerCnpj);
    const result = await billingSettings().updateOne({ ...profileFilter, "customers.cnpj": { $ne: cnpj } }, {
      $push: { customers: { cnpj, name, email, phone, address, observations, fiscalContactSaved: true,
        schedule: "", fixedAmount: null, hourlyRate: null, grossUp: null, template: "" } },
    });
    return result.modifiedCount ? json({ saved: true }, 201) : fail("CNPJ já cadastrado ou configuração fiscal indisponível.", 409);
  }

  const result = await billingSettings().updateOne({ ...profileFilter, "customers.cnpj": cnpj }, {
    $set: { "customers.$.name": name, "customers.$.email": email, "customers.$.phone": phone,
      "customers.$.address": address, "customers.$.observations": observations,
      "customers.$.fiscalContactSaved": true, "customers.$.inactive": false },
  });
  return result.matchedCount ? json({ saved: true }) : fail("Tomador não encontrado.", 404);
}

export async function POST(request: NextRequest) {
  const access = await fiscalAccess(request, true);
  if (!access) return fail("Acesso fiscal indisponível.", 403);
  if (!access.token && request.headers.get("sec-fetch-site") !== "same-origin") return fail("Origem da solicitação inválida.", 403);
  const input = await request.json().catch(() => null);
  const operation = input?.action;
  if (operation !== "issue" && operation !== "recover" && operation !== "syncCancellation") {
    return fail("Operação inválida.", 400);
  }
  const permitted = operation === "issue" ? canAccess(access, "issue")
    : operation === "recover" ? canAccess(access, "history") || canAccess(access, "lookup")
    : canAccess(access, "cancel");
  if (!permitted || (access.token && !canAccess(access, "api"))) return fail("Operação fiscal sem permissão.", 403);
  const profile = await billingSettings().findOne({ _id: access.profileId });
  if (!profile) return fail("Cadastro fiscal da empresa indisponível.", 503);
  if (access.issuerCnpj && !profile.issuerSettings) return fail("Configure os dados de emissão da empresa.", 503);
  const config = await settings(access.issuerCnpj ? {
    certificatePrefix: access.certificatePrefix, issuerCnpj: access.issuerCnpj, series: profile.issuerSettings?.series,
  } : undefined).catch(() => null);
  if (!config) return fail("Sua empresa não está com um certificado válido habilitado para emissão ou consultas que exigem certificado digital.", 503);
  try {
    validateCertificate(config);
  } catch {
    return fail("Sua empresa não está com um certificado válido habilitado para emissão ou consultas que exigem certificado digital.", 503);
  }

  if (input?.environment !== config.environment) return fail("Atualize a página para revisar o ambiente de emissão.", 409);
  if (input.action === "syncCancellation") {
    const key = typeof input.accessKey === "string" ? input.accessKey.trim().toUpperCase() : "";
    if (!/^[A-Z0-9]{50}$/.test(key)) return fail("Informe uma chave de acesso válida.", 400);
    const filter = { _id: notesIn(config.environment, access.certificatePrefix), accessKey: key, state: "issued" as const };
    const entry = await records().findOne(filter, { projection: { "cancellation.registeredAt": 1 } });
    if (!entry) return fail("Nota autorizada não encontrada no histórico da empresa.", 404);
    if (entry.cancellation) return json({ message: "O cancelamento já está registrado no histórico." });
    try {
      const cancellation = await findCancellation(config, key);
      if (!cancellation) return json({ message: "A SEFIN não retornou evento de cancelamento para esta nota." });
      await records().updateOne({ ...filter, _id: entry._id, cancellation: { $exists: false } }, { $set: { cancellation } });
      return json({ message: "Cancelamento confirmado pela SEFIN e registrado no histórico." });
    } catch {
      return fail("Não foi possível confirmar o cancelamento na SEFIN. Tente consultar novamente.", 502);
    }
  }
  if (!profile || !/^\d{14}$/.test(profile.issuerCnpj) || !/^\d{1,15}$/.test(profile.municipalRegistration)) {
    return fail("Cadastro fiscal da empresa indisponível.", 503);
  }
  const customer = profile.customers.find(item => item.cnpj === input?.customer && /^\d{14}$/.test(item.cnpj));
  const reference = input?.reference;
  if (!customer || typeof reference !== "string" || !refPattern.test(reference) || reference > businessDate().slice(0, 7)) {
    return fail("Selecione o tomador e informe o mês de referência.", 400);
  }
  const prefix = notePrefix(config.environment, access.certificatePrefix);
  const requestId = access.issuerCnpj ? input.requestId : undefined;
  if (access.issuerCnpj && (typeof requestId !== "string" || !requestIdPattern.test(requestId))) {
    return fail("Informe um identificador de solicitação válido.", 400);
  }
  const _id = prefix + (requestId ?? `${customer.cnpj}:${reference}`);
  const collection = records();
  const existing = await collection.findOne({ _id });

  if (existing && (existing.customer !== customer.cnpj || existing.reference !== reference)) {
    return fail("O identificador já foi usado para outra solicitação.", 409);
  }
  if (input.action === "recover") {
    if (!existing || existing.state === "rejected") return fail("Não há transmissão pendente para consultar.", 404);
    if (existing.state === "issued") return json({ accessKey: existing.accessKey });
    try {
      const suppliedKey = typeof input.accessKey === "string" ? input.accessKey.trim().toUpperCase() : "";
      if (suppliedKey && !/^[A-Z0-9]{50}$/.test(suppliedKey)) return fail("Informe uma chave de acesso válida.", 400);
      const key = suppliedKey || (await gateway(config, `/dps/${existing.dpsId}`)).data.chaveAcesso;
      if (!key || !/^[A-Z0-9]{50}$/.test(key)) return fail("A SEFIN ainda não confirmou a emissão. A solicitação segue pendente.", 409);
      const result = await gateway(config, `/nfse/${key}`);
      const stored = issuedDocument({ ...result.data, chaveAcesso: key });
      if (result.status !== 200 || !stored) return fail("A SEFIN localizou a chave, mas o XML está indisponível.", 502);
      if (!await matchesDeclaration(stored, existing.dpsId, config.environment, profile.issuerCnpj)) {
        return fail("A chave informada não corresponde à DPS pendente.", 409);
      }
      await collection.updateOne({ _id, dpsId: existing.dpsId }, {
        $set: { ...stored, state: "issued" }, $unset: { error: "" },
      });
      return json({ accessKey: key });
    } catch {
      return fail("A consulta à SEFIN falhou. A emissão segue pendente de confirmação.", 502);
    }
  }

  const now = new Date();
  const today = businessDate(now);
  const competence = access.issuerCnpj ? input.competence : today;
  if (typeof competence !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(competence) || competence > today ||
      (access.issuerCnpj && competence.slice(0, 7) !== reference) ||
      !Number.isFinite(Date.parse(competence)) || new Date(competence).toISOString().slice(0, 10) !== competence) {
    return fail("Informe uma data de competência válida no mês de referência.", 400);
  }
  const amount = input.amount;
  const observations = (typeof input.observations === "string" ? input.observations : customer.observations ?? "").trim().replace(/[\t\r\n]+/g, " ");
  const description = typeof input.description === "string" ? input.description.trim() : "";
  if (customer.inactive) return fail("Empresa excluída do cadastro de emissão.", 409);
  if (input.action !== "issue" || !Number.isSafeInteger(amount) || amount <= 0 || amount > 9999999999999 ||
      observations.length > 2000 || /[\p{Cc}\uFFFE\uFFFF]/u.test(observations) ||
      !description || description.length > 2000 || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/u.test(description)) {
    return fail("Confira o valor e a descrição do serviço.", 400);
  }
  if (existing && existing.state !== "rejected") {
    return fail("Já existe uma nota emitida ou pendente para esta solicitação.", 409);
  }

  let submission: ReturnType<typeof dps>;
  const counterId = access.issuerCnpj && profile.issuerSettings
    ? `${prefix}${profile.issuerSettings.municipality}:${config.series}`
    : `${config.environment}:${config.series}`;
  try {
    const counter = await mongoose.connection.db!.collection<{ _id: string; value: number }>("nfseCounters").findOneAndUpdate(
      { _id: counterId }, { $inc: { value: 1 } }, { upsert: true, returnDocument: "after" },
    );
    const number = counter!.value;
    submission = dps(config, number, profile, access.admin ? withFiscalDefaults(customer) : customer, amount, description, now, observations, competence);
    const entry: Record = { _id, customer: customer.cnpj, reference, number, dpsId: submission.id, state: "pending", requestId, competence };
    if (existing) {
      const reserved = await collection.replaceOne({ _id, state: "rejected", number: existing.number }, entry);
      if (!reserved.modifiedCount) return fail("Outro envio já está em andamento.", 409);
    } else {
      await collection.insertOne(entry);
    }
  } catch (error) {
    if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000) {
      return fail("Outro envio já está em andamento. Atualize o histórico.", 409);
    }
    return fail("Não foi possível preparar a declaração para transmissão.", 500);
  }

  try {
    const result = await logTransmission({
      environment: config.environment, issueId: _id, dpsId: submission.id,
      customer: customer.cnpj, reference, request: submission.payload,
    }, () => gateway(config, "/nfse", submission.payload));
    const document = result.status >= 200 && result.status < 300 ? issuedDocument(result.data) : null;
    if (document && await matchesDeclaration(document, submission.id, config.environment, profile.issuerCnpj)) {
      await collection.updateOne({ _id }, { $set: { ...document, state: "issued" } });
      return json({ accessKey: document.accessKey });
    }
    const errors = Array.isArray(result.data.erros) ? result.data.erros.map(item => ({
      code: item.codigo ?? item.Codigo,
      description: item.descricao ?? item.Descricao,
      detail: item.complemento ?? item.Complemento,
    })) : [];
    // A conflict or a duplicate DPS requires lookup before any new transmission.
    if ((result.status === 400 || result.status === 422) && errors.length &&
        errors.every(item => item.description && !/duplic|mesmo identificador|ja (?:existe|foi|esta)/i.test([item.description, item.detail].join(" ").normalize("NFD").replace(/\p{Diacritic}/gu, "")))) {
      const error = errors.map(item => [item.code, item.description, item.detail].filter(Boolean).join(" ")).join(" • ").slice(0, 1500);
      await collection.updateOne({ _id }, { $set: { state: "rejected", error } });
      return fail(error, 422);
    }
  } catch {
    // Keep the DPS identifier for reconciliation when the transport result is uncertain.
  }
  return fail("Emissão pendente de confirmação. Use Consultar emissão antes de tentar novamente.", 502);
}
