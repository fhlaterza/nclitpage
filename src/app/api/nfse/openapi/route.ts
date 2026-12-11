import type { NextRequest } from "next/server";
import { fiscalAccess } from "@/lib/nfse-access";

const text = { type: "string" };
const environment = { ...text, enum: ["test", "production"] };
const key = { ...text, pattern: "^[A-Z0-9]{50}$" };
const requestId = { ...text, pattern: "^[A-Za-z0-9_-]{1,80}$",
  description: "Use um identificador exclusivo por nota. Em caso de falha de comunicação, consulte este identificador antes de tentar novamente." };
const cnpj = { ...text, pattern: "^[0-9]{14}$" };
const reference = { ...text, pattern: "^[0-9]{4}-(0[1-9]|1[0-2])$" };
const competence = { ...text, format: "date" };
const amount = { type: "integer", minimum: 1, maximum: 9999999999999, description: "Valor em centavos." };

const object = (properties: object, required: string[] = []) => ({ type: "object", properties, required });
const json = (schema: object) => ({ "application/json": { schema } });
const body = (schema: object) => ({ required: true, content: json(schema) });
const action = (value: string) => ({ ...text, enum: [value] });
const error = (description: string) => ({ description, content: json(object({ error: text }, ["error"])) });
const errors = {
  "400": error("Campos inválidos."),
  "403": error("Token ausente, expirado ou sem acesso fiscal."),
  "404": error("Registro indisponível para esta empresa."),
  "409": error("Conflito, ambiente divergente ou transmissão que precisa ser consultada."),
  "422": error("DPS rejeitada pela SEFIN."),
  "502": error("Falha na consulta ou transmissão incerta. Consulte o estado antes de reenviar."),
  "503": error("Ambiente ou certificado indisponível."),
};
const query = (name: string, schema: object, description: string) => ({ in: "query", name, schema, description });
const customerFields = {
  cnpj, name: text, phone: text, email: { ...text, format: "email" },
  municipalityCode: { ...text, pattern: "^[0-9]{7}$" }, postalCode: { ...text, pattern: "^[0-9]{5}-?[0-9]{3}$" },
  street: text, number: text, complement: text, district: text, observations: { ...text, maxLength: 2000 },
};
const customerRequired = ["action", "cnpj", "name", "phone", "email", "municipalityCode", "postalCode", "street", "number", "district"];
const entry = object({
  _id: text, requestId, customer: cnpj, reference, competence,
  state: { ...text, enum: ["pending", "issued", "rejected"] }, accessKey: key, error: text,
  cancellation: object({ code: text, registeredAt: { ...text, format: "date-time" } }),
}, ["customer", "reference", "state"]);

const spec = {
  openapi: "3.0.3",
  info: { title: "API de NFS-e · Área do Cliente", version: "1.0.0",
    description: "A API atua somente sobre a empresa vinculada ao token. A emissão requer certificado válido e dados do emissor; atende ME/EPP do Simples Nacional com ISS sem retenção, sem regime especial e tributos apurados pelo Simples." },
  servers: [{ url: "/" }],
  security: [{ tokenDaEmpresa: [] }],
  components: { securitySchemes: { tokenDaEmpresa: { type: "http", scheme: "bearer" } } },
  paths: {
    "/api/nfse": {
      get: {
        summary: "Consultar notas, tomadores, XML e DANFSe",
        parameters: [
          query("page", { type: "integer", minimum: 0, maximum: 99999, default: 0 }, "Página do histórico."),
          query("key", key, "Chave da nota. Obrigatória com format."),
          query("requestId", requestId, "Filtro pelo identificador enviado na emissão, sem format."),
          query("format", { ...text, enum: ["xml", "pdf", "cancellation"] }, "Baixa o documento indicado pela chave."),
        ],
        responses: { "200": { description: "Histórico ou documento.",
          content: { ...json(object({
            environment: { ...environment, nullable: true }, issuerCnpj: cnpj, issuer: { type: "object" },
            records: { type: "array", items: entry }, customers: { type: "array", items: { type: "object" } }, hasMore: { type: "boolean" },
          })), "application/xml": { schema: { ...text, format: "binary" } },
          "application/pdf": { schema: { ...text, format: "binary" } } } }, ...errors },
      },
      post: {
        summary: "Emitir, recuperar emissão pendente ou sincronizar cancelamento",
        requestBody: body({ oneOf: [
          object({ action: action("issue"), environment, requestId, customer: cnpj, reference, competence, amount,
            description: { ...text, minLength: 1, maxLength: 2000 }, observations: { ...text, maxLength: 2000 } },
          ["action", "environment", "requestId", "customer", "reference", "competence", "amount", "description"]),
          object({ action: action("recover"), environment, requestId, customer: cnpj, reference, accessKey: key },
            ["action", "environment", "requestId", "customer", "reference"]),
          object({ action: action("syncCancellation"), environment, accessKey: key }, ["action", "environment", "accessKey"]),
        ] }),
        responses: { "200": { description: "Emissão confirmada ou resultado da consulta.",
          content: json(object({ accessKey: key, message: text })) }, ...errors },
      },
      patch: {
        summary: "Adicionar, editar, reativar ou arquivar tomador",
        requestBody: body({ oneOf: [
          object({ action: { ...text, enum: ["create", "update"] }, ...customerFields }, customerRequired),
          object({ action: action("archive"), cnpj }, ["action", "cnpj"]),
        ] }),
        responses: { "200": { description: "Tomador atualizado." }, "201": { description: "Tomador cadastrado." }, ...errors },
      },
    },
  },
};

export async function GET(request: NextRequest) {
  const access = await fiscalAccess(request, true);
  const headers = { "Cache-Control": "no-store" };
  if (!access?.issuerCnpj) return Response.json({ error: "Documentação restrita à área fiscal do cliente." }, { status: 403, headers });
  return Response.json(spec, { headers });
}
