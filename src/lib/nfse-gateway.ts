import { createPrivateKey, X509Certificate } from "node:crypto";
import { request } from "node:https";
import { createSecureContext } from "node:tls";
import { gzipSync, gunzipSync } from "node:zlib";
import { SignedXml } from "xml-crypto";
import { parseStringPromise, processors } from "xml2js";
import { certificateInfo, loadCertificate } from "./nfse-certificate";
import { businessDate, type BillingCustomer, type BillingProfile } from "./nfse-profile";


const ns = "http://www.sped.fazenda.gov.br/nfse";
const hosts = {
  test: "https://sefin.producaorestrita.nfse.gov.br/API/SefinNacional",
  production: "https://sefin.nfse.gov.br/SefinNacional",
};

export type Environment = keyof typeof hosts;

export function fiscalEnvironment(): Environment | null {
  const environment = process.env.NFSE_ENVIRONMENT;
  return environment === "test" || environment === "production" ? environment : null;
}

export function configuredCertificate() {
  return process.env.NFSE_CERTIFICATE_PEM?.replaceAll("\\n", "\n");
}

export async function hasUsableCertificate(environment: Environment, prefix: string, issuerCnpj?: string) {
  try {
    const stored = await loadCertificate(prefix + environment);
    const certificate = issuerCnpj
      ? (stored?.cnpj === issuerCnpj ? stored?.certificate : undefined)
      : stored?.certificate ?? configuredCertificate();
    const privateKey = stored?.privateKey ?? (!issuerCnpj ? process.env.NFSE_PRIVATE_KEY_PEM?.replaceAll("\\n", "\n") : undefined);
    return !!certificate && !!privateKey && certificateInfo(certificate).status === "valid" &&
      new X509Certificate(certificate).checkPrivateKey(createPrivateKey(privateKey));
  } catch {
    return false;
  }
}

export async function settings(client?: { certificatePrefix: string; series?: string; issuerCnpj: string }) {
  const environment = fiscalEnvironment();
  if (!environment) return null;
  const saved = await loadCertificate((client?.certificatePrefix ?? "") + environment);
  if (client && (!saved || saved.cnpj !== client.issuerCnpj)) return null;
  const certificate = saved?.certificate ?? configuredCertificate();
  const privateKey = saved?.privateKey ?? process.env.NFSE_PRIVATE_KEY_PEM?.replaceAll("\\n", "\n");
  const series = client ? client.series : process.env.NFSE_DPS_SERIES;
  if (!certificate || !privateKey || !series || !/^[1-9]\d{0,4}$/.test(series) || Number(series) > 49999) return null;
  return { environment, certificate, privateKey, series };
}

type Settings = NonNullable<Awaited<ReturnType<typeof settings>>>;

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

export function dps(config: Settings, number: number, profile: BillingProfile, customer: BillingCustomer, amount: number, description: string, now = new Date(), observations = "", competence = businessDate(now)) {
  const fiscal = profile.issuerSettings;
  const municipality = fiscal?.municipality ?? "3505708";
  const serviceMunicipality = fiscal?.serviceMunicipality ?? municipality;
  const nationalTaxCode = fiscal?.nationalTaxCode ?? "010701";
  const municipalTaxCode = fiscal?.municipalTaxCode ?? "220";
  const municipalCodeXml = municipalTaxCode ? `<cTribMun>${municipalTaxCode}</cTribMun>` : "";
  const nbs = fiscal?.nbs ?? "115013000";
  const rate = fiscal?.simplesRate ?? "9.00";
  const id = `DPS${municipality}2${profile.issuerCnpj}${config.series.padStart(5, "0")}${String(number).padStart(15, "0")}`;
  const localTimestamp = new Date(now.getTime() - 3 * 3600_000).toISOString().slice(0, 19) + "-03:00";
  const address = customer.address;
  const observationsXml = observations ? `<infoCompl><xInfComp>${escapeXml(observations)}</xInfComp></infoCompl>` : "";
  const addressXml = address ? `<end><endNac><cMun>${escapeXml(address.municipalityCode)}</cMun><CEP>${escapeXml(address.postalCode)}</CEP></endNac><xLgr>${escapeXml(address.street)}</xLgr><nro>${escapeXml(address.number)}</nro>${address.complement ? `<xCpl>${escapeXml(address.complement)}</xCpl>` : ""}<xBairro>${escapeXml(address.district)}</xBairro></end>` : "";
  const xml = `<DPS xmlns="${ns}" versao="${config.environment === "test" ? "1.02" : "1.01"}"><infDPS Id="${id}">
<tpAmb>${config.environment === "production" ? 1 : 2}</tpAmb><dhEmi>${localTimestamp}</dhEmi><verAplic>NCLIT-1.0</verAplic>
<serie>${config.series}</serie><nDPS>${number}</nDPS><dCompet>${competence}</dCompet><tpEmit>1</tpEmit>${config.environment === "test" ? "<finNFSe>0</finNFSe>" : ""}<cLocEmi>${municipality}</cLocEmi>
<prest><CNPJ>${profile.issuerCnpj}</CNPJ><IM>${profile.municipalRegistration}</IM><regTrib><opSimpNac>3</opSimpNac><regApTribSN>1</regApTribSN><regEspTrib>0</regEspTrib></regTrib></prest>
<toma><CNPJ>${customer.cnpj}</CNPJ><xNome>${escapeXml(customer.name)}</xNome>${addressXml}<fone>${escapeXml(customer.phone)}</fone><email>${escapeXml(customer.email)}</email></toma>${config.environment === "test" ? "<indDest>0</indDest>" : ""}
<serv><locPrest><cLocPrestacao>${serviceMunicipality}</cLocPrestacao></locPrest><cServ><cTribNac>${nationalTaxCode}</cTribNac>${municipalCodeXml}${config.environment === "test" ? `<cNBS>${nbs}</cNBS>` : ""}<xDescServ>${escapeXml(description)}</xDescServ>${config.environment === "production" ? `<cNBS>${nbs}</cNBS>` : ""}</cServ>${observationsXml}</serv>
<valores><vServPrest><vServ>${(amount / 100).toFixed(2)}</vServ></vServPrest><trib><tribMun><tribISSQN>1</tribISSQN><tpRetISSQN>1</tpRetISSQN></tribMun><tribFed><piscofins><CST>00</CST><tpRetPisCofins>0</tpRetPisCofins></piscofins></tribFed><totTrib><pTotTribSN>${rate}</pTotTribSN></totTrib></trib></valores>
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
  eventoXmlGZipB64?: string;
  chaveAcesso?: string;
  nfseXmlGZipB64?: string;
  erros?: {
    codigo?: string; descricao?: string; complemento?: string;
    Codigo?: string; Descricao?: string; Complemento?: string;
  }[];
};

const cancellationEvents = ["101101", "105102", "105104", "305101"] as const;
type CancellationCode = typeof cancellationEvents[number];

export type InvoiceCancellation = { code: CancellationCode; registeredAt: Date; xml: string };

export async function parseCancellation(encoded: string, key: string, code: CancellationCode, environment: Environment): Promise<InvoiceCancellation> {
  const xml = gunzipSync(Buffer.from(encoded, "base64"), { maxOutputLength: 4_000_000 }).toString("utf8");
  const parsed = await parseStringPromise(xml, { explicitArray: false, tagNameProcessors: [processors.stripPrefix] }) as {
    evento?: { infEvento?: { $?: { Id?: string }; dhProc?: string;
      pedRegEvento?: { infPedReg?: { chNFSe?: string; tpAmb?: string } & Partial<Record<`e${CancellationCode}`, unknown>> } } };
  };
  const event = parsed.evento?.infEvento;
  const request = event?.pedRegEvento?.infPedReg;
  const registeredAt = new Date(event?.dhProc ?? "");
  if (event?.$?.Id !== `EVT${key}${code}001` || request?.chNFSe !== key || request[`e${code}`] == null ||
      request.tpAmb !== (environment === "production" ? "1" : "2") || !Number.isFinite(registeredAt.getTime())) {
    throw new Error("Evento incompatível com a NFS-e consultada.");
  }
  return { code, registeredAt, xml };
}

export async function findCancellation(config: Settings, key: string) {
  const results = await Promise.allSettled(cancellationEvents.map(async code => {
    const { status, data } = await gateway(config, `/nfse/${key}/eventos/${code}/1`);
    if (status === 404) return null;
    if (status !== 200 || typeof data.eventoXmlGZipB64 !== "string") throw new Error("Consulta de eventos indisponível.");
    return parseCancellation(data.eventoXmlGZipB64, key, code, config.environment);
  }));
  for (const result of results) {
    if (result.status === "fulfilled" && result.value) return result.value;
  }
  if (results.some(result => result.status === "rejected")) throw new Error("Não foi possível consultar todos os eventos.");
  return null;
}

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
