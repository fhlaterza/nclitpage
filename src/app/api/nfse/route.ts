import mongoose from "mongoose";
import { parseStringPromise } from "xml2js";
import { NextRequest, NextResponse } from "next/server";
import { clientSession } from "@/lib/client-session";
import { businessDate, type BillingProfile } from "@/lib/nfse-profile";
import { dps, gateway, issuedDocument, settings, validateCertificate } from "@/lib/nfse-gateway";
import { renderInvoiceSummary } from "@/lib/nfse-pdf";
import { logTransmission } from "@/lib/nfse-transmission-log";

type Record = {
  _id: string;
  customer: string;
  reference: string;
  number: number;
  dpsId: string;
  state: "pending" | "rejected" | "issued";
  error?: string;
  accessKey?: string;
  xml?: string;
};

const json = (value: unknown, status = 200) => NextResponse.json(value, {
  status, headers: { "Cache-Control": "no-store" },
});
const fail = (error: string, status: number) => json({ error }, status);
const records = () => mongoose.connection.db!.collection<Record>("nfseIssues");
const billing = () => mongoose.connection.db!.collection<BillingProfile & { _id: string }>("nfseSettings")
  .findOne({ _id: "billing" });
const refPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
const noteId = (environment: string, customer: string, reference: string) => `${environment}:${customer}:${reference}`;

export async function GET(request: NextRequest) {
  if (!(await clientSession(request))?.admin) return fail("Acesso restrito ao administrador.", 403);
  const config = settings();
  const format = request.nextUrl.searchParams.get("format");
  if (!format) {
    const profile = await billing();
    const customers = profile?.customers ?? [];
    if (!config) return json({ environment: null, records: [], customers });
    const history = await records().find({ _id: { $regex: `^${config.environment}:` } }, {
      projection: { customer: 1, reference: 1, state: 1, accessKey: 1, error: 1 },
    }).sort({ reference: -1, _id: 1 }).limit(36).toArray();
    return json({ environment: config.environment, records: history, customers });
  }
  if (!config) return fail("Ambiente de emissão indisponível.", 503);
  const key = request.nextUrl.searchParams.get("key") ?? "";
  if (!/^[A-Z0-9]{50}$/.test(key) || !["xml", "pdf"].includes(format)) return fail("Formato ou chave inválidos.", 400);
  const entry = await records().findOne({ _id: { $regex: `^${config.environment}:` }, accessKey: key, state: "issued" });
  if (!entry?.xml) return fail("Nota não encontrada.", 404);
  try {
    const body = format === "xml" ? entry.xml : new Uint8Array(await renderInvoiceSummary(entry.xml, key, config.environment));
    return new Response(body, { headers: {
      "Content-Type": format === "xml" ? "application/xml; charset=utf-8" : "application/pdf",
      "Content-Disposition": `attachment; filename="nfse-${key}.${format}"`,
      "Cache-Control": "no-store",
    } });
  } catch {
    return fail("Não foi possível gerar o PDF. O XML autorizado continua disponível.", 502);
  }
}

export async function POST(request: NextRequest) {
  if (!(await clientSession(request))?.admin) return fail("Acesso restrito ao administrador.", 403);
  if (request.headers.get("sec-fetch-site") !== "same-origin") return fail("Origem da solicitação inválida.", 403);
  const config = settings();
  if (!config) return fail("Configure o ambiente, o certificado e a série da DPS.", 503);
  try {
    validateCertificate(config);
  } catch {
    return fail("Certificado digital ou chave privada inválidos.", 503);
  }
  const input = await request.json().catch(() => null);
  if (input?.environment !== config.environment) return fail("Atualize a página para revisar o ambiente de emissão.", 409);
  const profile = await billing();
  if (!profile || !/^\d{14}$/.test(profile.issuerCnpj) || !/^\d{1,15}$/.test(profile.municipalRegistration)) {
    return fail("Cadastro fiscal da empresa indisponível.", 503);
  }
  const customer = profile.customers.find(item => item.cnpj === input?.customer && /^\d{14}$/.test(item.cnpj));
  const reference = input?.reference;
  if (!customer || typeof reference !== "string" || !refPattern.test(reference) || reference > businessDate().slice(0, 7)) {
    return fail("Selecione o tomador e informe o mês de referência.", 400);
  }
  const _id = noteId(config.environment, customer.cnpj, reference);
  const collection = records();
  const existing = await collection.findOne({ _id });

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
      const parsed = await parseStringPromise(stored.xml, { explicitArray: false }) as {
        NFSe?: { infNFSe?: { $?: { Id?: string }; DPS?: { infDPS?: { $?: { Id?: string } } } } };
      };
      const note = parsed.NFSe?.infNFSe;
      if (note?.$?.Id !== `NFS${key}` || note?.DPS?.infDPS?.$?.Id !== existing.dpsId) {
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

  const amount = input.amount;
  const description = typeof input.description === "string" ? input.description.trim() : "";
  if (input.action !== "issue" || !Number.isSafeInteger(amount) || amount <= 0 || amount > 9999999999999 ||
      !description || description.length > 2000 || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/u.test(description)) {
    return fail("Confira o valor e a descrição do serviço.", 400);
  }
  if (existing && existing.state !== "rejected") {
    return fail("Já existe uma nota emitida ou pendente para este tomador e mês.", 409);
  }

  let submission: ReturnType<typeof dps>;
  try {
    const counter = await mongoose.connection.db!.collection<{ _id: string; value: number }>("nfseCounters").findOneAndUpdate(
      { _id: `${config.environment}:${config.series}` }, { $inc: { value: 1 } }, { upsert: true, returnDocument: "after" },
    );
    const number = counter!.value;
    submission = dps(config, number, profile, customer, amount, description);
    const entry: Record = { _id, customer: customer.cnpj, reference, number, dpsId: submission.id, state: "pending" };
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
    if (document) {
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
