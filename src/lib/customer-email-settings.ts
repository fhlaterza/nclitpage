import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import mongoose from "mongoose";

type StoredSettings = {
  _id: string;
  provider: "resend";
  from: string;
  ciphertext: string;
  iv: string;
  tag: string;
};

const scope = () => process.env.VERCEL_ENV || process.env.NODE_ENV || "development";
const settings = () => mongoose.connection.db!.collection<StoredSettings>("customerEmailSettings");
const context = () => Buffer.from("ncl-customer-email:" + scope());

function storageKey() {
  const raw = process.env.NCL_EMAIL_STORAGE_KEY;
  return raw && /^[0-9a-f]{64}$/i.test(raw)
    ? Buffer.from(hkdfSync("sha256", Buffer.from(raw, "hex"), "", context(), 32))
    : null;
}

export async function customerEmailStatus() {
  const stored = await settings().findOne({ _id: scope() }, { projection: { from: 1, provider: 1 } });
  const from = stored?.from ?? process.env.NCL_MAIL_FROM?.trim() ?? "";
  return {
    provider: stored?.provider ?? "resend",
    from,
    hasKey: Boolean(stored || process.env.RESEND_API_KEY?.trim()),
    editable: Boolean(storageKey()),
  };
}

export async function customerEmailCredentials() {
  const stored = await settings().findOne({ _id: scope() });
  if (!stored) {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    const from = process.env.NCL_MAIL_FROM?.trim();
    return apiKey && from ? { apiKey, from } : null;
  }
  const key = storageKey();
  if (!key) return null;
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(stored.iv, "base64"));
  decipher.setAAD(context());
  decipher.setAuthTag(Buffer.from(stored.tag, "base64"));
  const apiKey = Buffer.concat([decipher.update(Buffer.from(stored.ciphertext, "base64")), decipher.final()]).toString("utf8");
  return { apiKey, from: stored.from };
}

export async function saveCustomerEmailSettings(from: string, apiKey: string) {
  const key = storageKey();
  if (!key) return "A configuração administrativa de e-mail precisa de uma chave de proteção no servidor.";
  if (!apiKey) {
    const updated = await settings().updateOne({ _id: scope() }, { $set: { from } });
    if (updated.matchedCount) return;
    apiKey = process.env.RESEND_API_KEY?.trim() ?? "";
    if (!apiKey) return "Informe a chave do Resend para configurar o e-mail.";
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(context());
  const ciphertext = Buffer.concat([cipher.update(apiKey, "utf8"), cipher.final()]);
  await settings().updateOne({ _id: scope() }, { $set: {
    provider: "resend", from, ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"),
  } }, { upsert: true });
}
