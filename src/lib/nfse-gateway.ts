import { createPrivateKey, X509Certificate } from "node:crypto";
import { request } from "node:https";
import { createSecureContext } from "node:tls";
import { gzipSync, gunzipSync } from "node:zlib";
import { SignedXml } from "xml-crypto";
import { businessDate, type BillingCustomer, type BillingProfile } from "./nfse-profile";

const municipality = "3505708";
const ns = "http://www.sped.fazenda.gov.br/nfse";
const hosts = {
  test: "https://sefin.producaorestrita.nfse.gov.br/API/SefinNacional",
  production: "https://sefin.nfse.gov.br/SefinNacional",
};

export type Environment = keyof typeof hosts;

export function settings() {
  const environment = process.env.NFSE_ENVIRONMENT;
  if (environment !== "test" && environment !== "production") return null;
  const certificate = process.env.NFSE_CERTIFICATE_PEM?.replaceAll("\\n", "\n");
  const privateKey = process.env.NFSE_PRIVATE_KEY_PEM?.replaceAll("\\n", "\n");
  const series = process.env.NFSE_DPS_SERIES;
  if (!certificate || !privateKey || !series || !/^[1-9]\d{0,4}$/.test(series) || Number(series) > 49999) return null;
  return { environment: environment as Environment, certificate, privateKey, series };
}

type Settings = NonNullable<ReturnType<typeof settings>>;

export function validateCertificate(config: Settings) {
  const certificate = new X509Certificate(config.certificate);
  if (!certificate.checkPrivateKey(createPrivateKey(config.privateKey))) throw new Error("Certificado e chave incompatíveis.");
  if (Date.parse(certificate.validTo) <= Date.now() || Date.parse(certificate.validFrom) > Date.now()) {
    throw new Error("Certificado fora do prazo de validade.");
  }
  createSecureContext({ cert: config.certificate, key: config.privateKey });
}

function escapeXml(value: string) {
  return value.replace(/[&<>]/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[character]!);
}

export function dps(config: Settings, number: number, profile: BillingProfile, customer: BillingCustomer, amount: number, description: string, now = new Date()) {
  const id = `DPS${municipality}2${profile.issuerCnpj}${config.series.padStart(5, "0")}${String(number).padStart(15, "0")}`;
  const localTimestamp = new Date(now.getTime() - 3 * 3600_000).toISOString().slice(0, 19) + "-03:00";
  const xml = `<DPS xmlns="${ns}" versao="${config.environment === "test" ? "1.02" : "1.01"}"><infDPS Id="${id}">
<tpAmb>${config.environment === "production" ? 1 : 2}</tpAmb><dhEmi>${localTimestamp}</dhEmi><verAplic>NCLIT-1.0</verAplic>
<serie>${config.series}</serie><nDPS>${number}</nDPS><dCompet>${businessDate(now)}</dCompet><tpEmit>1</tpEmit>${config.environment === "test" ? "<finNFSe>0</finNFSe>" : ""}<cLocEmi>${municipality}</cLocEmi>
<prest><CNPJ>${profile.issuerCnpj}</CNPJ><IM>${profile.municipalRegistration}</IM><regTrib><opSimpNac>3</opSimpNac><regApTribSN>1</regApTribSN><regEspTrib>0</regEspTrib></regTrib></prest>
<toma><CNPJ>${customer.cnpj}</CNPJ><xNome>${escapeXml(customer.name)}</xNome><fone>${escapeXml(customer.phone)}</fone><email>${escapeXml(customer.email)}</email></toma>${config.environment === "test" ? "<indDest>0</indDest>" : ""}
<serv><locPrest><cLocPrestacao>${municipality}</cLocPrestacao></locPrest><cServ><cTribNac>010701</cTribNac><cTribMun>220</cTribMun>${config.environment === "test" ? "<cNBS>115013000</cNBS>" : ""}<xDescServ>${escapeXml(description)}</xDescServ>${config.environment === "production" ? "<cNBS>115013000</cNBS>" : ""}</cServ></serv>
<valores><vServPrest><vServ>${(amount / 100).toFixed(2)}</vServ></vServPrest><trib><tribMun><tribISSQN>1</tribISSQN><tpRetISSQN>1</tpRetISSQN></tribMun><tribFed><piscofins><CST>00</CST><tpRetPisCofins>0</tpRetPisCofins></piscofins></tribFed><totTrib><pTotTribSN>9.00</pTotTribSN></totTrib></trib></valores>
</infDPS></DPS>`;
  const c14n = "http://www.w3.org/2001/10/xml-exc-c14n#WithComments";
  const signer = new SignedXml({
    privateKey: config.privateKey, publicCert: new X509Certificate(config.certificate).toString(),
    signatureAlgorithm: "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
    canonicalizationAlgorithm: c14n,
  });
  const xpath = "//*[local-name(.)='infDPS']";
  signer.addReference({
    xpath,
    transforms: ["http://www.w3.org/2000/09/xmldsig#enveloped-signature", c14n],
    digestAlgorithm: "http://www.w3.org/2001/04/xmlenc#sha256",
  });
  signer.computeSignature(xml.replace(/>\s+</g, "><"), { location: { reference: xpath, action: "after" } });
  return { id, payload: { dpsXmlGZipB64: gzipSync('<?xml version="1.0" encoding="UTF-8"?>' + signer.getSignedXml()).toString("base64") } };
}

type GatewayReply = {
  chaveAcesso?: string;
  nfseXmlGZipB64?: string;
  erros?: {
    codigo?: string; descricao?: string; complemento?: string;
    Codigo?: string; Descricao?: string; Complemento?: string;
  }[];
};

export function gateway(config: Settings, path: string, payload?: { dpsXmlGZipB64: string }) {
  const body = payload && JSON.stringify(payload);
  return new Promise<{ status: number; data: GatewayReply; responseBody: string }>((resolve, reject) => {
    const call = request(hosts[config.environment] + path, {
      cert: config.certificate, key: config.privateKey,
      method: body ? "POST" : "GET",
      headers: body ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) } : {},
      signal: AbortSignal.timeout(15_000),
    }, response => {
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > 4_000_000) response.destroy(new Error("Resposta acima do limite."));
        else chunks.push(chunk);
      });
      response.on("error", reject);
      response.on("end", () => {
        try {
          const responseBody = Buffer.concat(chunks).toString("utf8");
          let data: GatewayReply;
          try {
            const parsed: unknown = JSON.parse(responseBody);
            data = parsed && typeof parsed === "object" ? parsed as GatewayReply : {};
          } catch {
            data = {};
          }
          resolve({ status: response.statusCode ?? 0, data, responseBody });
        } catch (error) { reject(error); }
      });
    });
    call.on("error", reject);
    call.end(body);
  });
}

export function issuedDocument(data: GatewayReply) {
  if (!data.chaveAcesso || !/^[A-Z0-9]{50}$/.test(data.chaveAcesso) || !data.nfseXmlGZipB64) return null;
  return {
    accessKey: data.chaveAcesso,
    xml: gunzipSync(Buffer.from(data.nfseXmlGZipB64, "base64"), { maxOutputLength: 4_000_000 }).toString("utf8"),
  };
}
