import type { NextRequest } from "next/server";
import { canAccess } from "@/lib/client-session";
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
const json = <Schema extends object>(schema: Schema) => ({ "application/json": { schema } });
const body = <Schema extends object>(schema: Schema) => ({ required: true, content: json(schema) });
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
  components: { securitySchemes: {
    tokenDaEmpresa: { type: "http", scheme: "bearer" },
    sessaoDoSite: { type: "apiKey", in: "cookie", name: "ncl_session" },
    tokenDeLogin: { type: "http", scheme: "bearer" },
  } },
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

const sessionSecurity = [{ sessaoDoSite: [] }];
const portalOperation = (summary: string, description: string) => ({
  summary, description, security: sessionSecurity, responses: { "200": { description: "Solicitação concluída." }, ...errors },
});

// Add company-specific integrations here with their authorized company profile IDs.
const integrationCatalog: {
  path: string; audience: "all-companies" | readonly string[];
  methods: Record<string, object>;
}[] = [];

const siteEndpoints = {
  "/api/auth/login": { post: {
    ...portalOperation("Autenticar no site", "Cria a sessão do portal com usuário e senha."), security: [],
    requestBody: body(object({ email: text, password: { ...text, format: "password" } }, ["email", "password"])),
  } },
  "/api/me": { get: {
    ...portalOperation("Consultar identidade", "Retorna os dados do usuário para o token de login."),
    security: [{ tokenDeLogin: [] }],
  } },
  "/api/cliente/{action}": {
    parameters: [{ name: "action", in: "path", required: true, schema: text }],
    get: portalOperation("Consultar informações do portal", "Ações existentes: sessao, administracao e xml."),
    post: portalOperation("Operar o portal", "Ações existentes: cadastro, ativacao, sair, xml, empresa, aprovar, perfil-fiscal, perfil-usuario e atribuir-perfil."),
  },
  "/api/nfse/certificate": {
    get: portalOperation("Consultar metadados do certificado", "Usa o certificado da NCL no escopo NCL, ou o da empresa vinculada no escopo da empresa."),
    post: { ...portalOperation("Enviar certificado PFX", "Acesso limitado ao emissor do perfil e protegido pela sessão do site."),
      requestBody: { required: true, content: { "multipart/form-data": { schema: object({
        pfx: { ...text, format: "binary" }, password: { ...text, format: "password" }, environment,
      }, ["pfx", "password", "environment"]) } } } },
  },
  "/api/nfse/issuer": {
    patch: portalOperation("Salvar dados do emissor", "Disponível para o emissor no escopo da empresa."),
  },
  "/api/nfse/token": {
    post: { ...portalOperation("Gerar ou revogar token", "Operação de sessão exclusiva da empresa vinculada."),
      requestBody: body(object({ action: { ...text, enum: ["rotate", "revoke"] } }, ["action"])) },
  },
  "/api/nfse/openapi": { get: portalOperation("Obter o catálogo OpenAPI", "A especificação depende das permissões e do escopo do perfil.") },
};

export async function GET(request: NextRequest) {
  const access = await fiscalAccess(request, true);
  const headers = { "Cache-Control": "no-store" };
  if (!access || !canAccess(access, "api")) return Response.json({ error: "Acesso à documentação sem permissão." }, { status: 403, headers });

  const base = spec.paths["/api/nfse"];
  const actions = base.post.requestBody.content["application/json"].schema;
  const postOperations = [
    ...(access.admin || canAccess(access, "issue") ? [actions.oneOf[0]] : []),
    ...(access.admin || canAccess(access, "lookup") || canAccess(access, "history") ? [actions.oneOf[1]] : []),
    ...(access.admin || canAccess(access, "cancel") ? [actions.oneOf[2]] : []),
  ];
  const paths: Record<string, object> = {};
  const allowed = {
    ...(access.admin || canAccess(access, "companies") || canAccess(access, "issue") ||
      canAccess(access, "lookup") || canAccess(access, "history") || canAccess(access, "cancel") ? {
        get: { ...base.get, ...(access.admin ? { security: [...sessionSecurity, ...spec.security] } : {}) },
      } : {}),
    ...(postOperations.length ? { post: {
      ...base.post, summary: "Operações de emissão e cancelamento conforme o perfil",
      ...(access.admin ? { security: [...sessionSecurity, ...spec.security] } : {}),
      requestBody: body({ oneOf: access.admin ? postOperations.map((schema, index) => ({
        ...schema,
        description: index < 2 ? "requestId e competence são exigidos na emissão por empresa, conforme a operação. A NCL usa o fluxo mensal da sessão administrativa." : undefined,
        required: schema.required.filter(field => field !== "requestId" && field !== "competence"),
      })) : postOperations }),
    } } : {}),
    ...(access.admin || canAccess(access, "companies") ? {
      patch: { ...base.patch, ...(access.admin ? { security: [...sessionSecurity, ...spec.security] } : {}) },
    } : {}),
  };
  if (Object.keys(allowed).length) paths["/api/nfse"] = allowed;
  if (access.admin) Object.assign(paths, siteEndpoints);
  for (const entry of integrationCatalog) {
    if (access.admin || entry.audience === "all-companies" || entry.audience.includes(access.profileId)) {
      paths[entry.path] = entry.methods;
    }
  }
  return Response.json({
    ...spec,
    info: access.admin ? { ...spec.info, title: "Catálogo administrativo de APIs",
      description: "Catálogo das rotas do portal, da NCL e das integrações de clientes. A documentação não concede acesso aos dados nem permite usar tokens de outras empresas." } : spec.info,
    paths,
  }, { headers });
}
