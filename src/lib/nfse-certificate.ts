import { createCipheriv, createDecipheriv, createPrivateKey, randomBytes, X509Certificate } from "node:crypto";
import { createSecureContext } from "node:tls";
import forge from "node-forge";
import mongoose from "mongoose";

type StoredPfx = { _id: string; ciphertext: string; iv: string; tag: string; updatedAt: Date };
type Pfx = { pfx: string; password: string };

const registry = () => mongoose.connection.db!.collection<StoredPfx>("nfseCertificates");

function storageKey() {
  const raw = process.env.NFSE_CERTIFICATE_STORAGE_KEY;
  return raw && /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, "hex") : null;
}

export function certificateUploadEnabled() {
  return storageKey() !== null;
}

export function sealPfx(value: Pfx, environment: string, key: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
  cipher.setAAD(Buffer.from(`ncl-nfse-pfx:${environment}`));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return { ciphertext: ciphertext.toString("base64"), iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64") };
}

export function openPfx(record: Pick<StoredPfx, "ciphertext" | "iv" | "tag">, environment: string, key: Buffer): Pfx {
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(record.iv, "base64"), { authTagLength: 16 });
  decipher.setAAD(Buffer.from(`ncl-nfse-pfx:${environment}`));
  decipher.setAuthTag(Buffer.from(record.tag, "base64"));
  const json = Buffer.concat([decipher.update(Buffer.from(record.ciphertext, "base64")), decipher.final()]).toString("utf8");
  return JSON.parse(json) as Pfx;
}

export function readPfx(bytes: Buffer, password: string) {
  createSecureContext({ pfx: bytes, passphrase: password });
  const file = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(bytes.toString("binary")), password);
  const privateKeys = [forge.pki.oids.pkcs8ShroudedKeyBag, forge.pki.oids.keyBag].flatMap(type =>
    (file.getBags({ bagType: type })[type] ?? []).flatMap(bag => bag.key ? [bag.key] : []),
  );
  if (privateKeys.length !== 1) throw new Error("O PFX deve conter uma chave privada.");
  const privateKey = forge.pki.privateKeyToPem(privateKeys[0]);
  const key = createPrivateKey(privateKey);
  if (key.asymmetricKeyType !== "rsa") throw new Error("O certificado da NFS-e deve usar uma chave RSA.");

  const type = forge.pki.oids.certBag;
  const certificates = (file.getBags({ bagType: type })[type] ?? []).flatMap(bag => bag.cert ? [bag.cert] : []);
  const leaf = certificates.find(cert => new X509Certificate(forge.pki.certificateToPem(cert)).checkPrivateKey(key));
  if (!leaf) throw new Error("O PFX não contém o certificado correspondente à chave.");
  const certificate = [leaf, ...certificates.filter(cert => cert !== leaf)].map(cert => forge.pki.certificateToPem(cert)).join("");
  const holder = leaf.subject.getField("CN")?.value ?? "";
  const cnpj = typeof holder === "string" ? holder.match(/(?:^|:|\s)(\d{14})\s*$/)?.[1] : undefined;
  return { certificate, privateKey, cnpj };
}

export function certificateInfo(pem: string) {
  const certificate = new X509Certificate(pem);
  const validFrom = new Date(certificate.validFrom);
  const validTo = new Date(certificate.validTo);
  const now = new Date();
  return {
    subject: certificate.subject, issuer: certificate.issuer, validFrom, validTo,
    status: now >= validTo ? "expired" : now < validFrom ? "notYetValid" : "valid",
  };
}

export async function loadCertificate(environment: string) {
  const record = await registry().findOne({ _id: environment });
  if (!record) return null;
  const key = storageKey();
  if (!key) throw new Error("Chave de proteção do certificado indisponível.");
  const saved = openPfx(record, environment, key);
  return { ...readPfx(Buffer.from(saved.pfx, "base64"), saved.password), updatedAt: record.updatedAt };
}

export async function saveCertificate(environment: string, pfx: Buffer, password: string) {
  const key = storageKey();
  if (!key) throw new Error("Chave de proteção do certificado indisponível.");
  const encrypted = sealPfx({ pfx: pfx.toString("base64"), password }, environment, key);
  await registry().updateOne({ _id: environment }, { $set: { ...encrypted, updatedAt: new Date() } }, { upsert: true });
}
