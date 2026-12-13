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

function zohoCredentials() {
  const clientId = process.env.ZOHO_MAIL_CLIENT_ID?.trim();
  const clientSecret = process.env.ZOHO_MAIL_CLIENT_SECRET?.trim();
  const refreshToken = process.env.ZOHO_MAIL_REFRESH_TOKEN?.trim();
  const accountId = process.env.ZOHO_MAIL_ACCOUNT_ID?.trim();
  const region = process.env.ZOHO_MAIL_REGION?.trim() || "com";
  const from = process.env.ZOHO_MAIL_FROM?.trim();
  if (!clientId || !clientSecret || !refreshToken || !accountId || !/^\d+$/.test(accountId) || !from ||
      !["com", "eu", "in", "com.au", "jp", "ca", "sa"].includes(region)) return null;
  return { provider: "zoho" as const, from, clientId, clientSecret, refreshToken, accountId,
    accountsHost: `https://accounts.zoho.${region}`, mailHost: `https://mail.zoho.${region}` };
}

export async function customerEmailStatus() {
  if (process.env.NCL_EMAIL_PROVIDER === "zoho") {
    return { provider: "zoho", from: process.env.ZOHO_MAIL_FROM?.trim() ?? "", hasKey: !!zohoCredentials(), editable: false };
  }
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
  if (process.env.NCL_EMAIL_PROVIDER === "zoho") return zohoCredentials();
  const stored = await settings().findOne({ _id: scope() });
  if (!stored) {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    const from = process.env.NCL_MAIL_FROM?.trim();
    return apiKey && from ? { provider: "resend" as const, apiKey, from } : null;
  }
  const key = storageKey();
  if (!key) return null;
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(stored.iv, "base64"));
  decipher.setAAD(context());
  decipher.setAuthTag(Buffer.from(stored.tag, "base64"));
  const apiKey = Buffer.concat([decipher.update(Buffer.from(stored.ciphertext, "base64")), decipher.final()]).toString("utf8");
  return { provider: "resend" as const, apiKey, from: stored.from };
}

export async function saveCustomerEmailSettings(from: string, apiKey: string) {
  if (process.env.NCL_EMAIL_PROVIDER === "zoho") return "O Zoho Mail é configurado nas variáveis do servidor.";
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
