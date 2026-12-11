import { createHash } from "node:crypto";
import { connectToDatabase } from "@/lib/db";
import mongoose from "mongoose";
import type { NextRequest } from "next/server";
import Company from "@/models/CustomerCompany";
import { clientSession } from "@/lib/client-session";
import type { BillingProfile } from "@/lib/nfse-profile";

export const fiscalProfiles = () => mongoose.connection.db!.collection<BillingProfile & { _id: string; enabled?: boolean; apiDigest?: string; apiExpiresAt?: Date }>("nfseSettings");

export function digestFiscalToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function fiscalAccess(request: NextRequest, allowToken = false) {
  const header = request.headers.get("authorization");
  if (header === null) return fiscalAccessForSession(await clientSession(request));
  const token = allowToken && header.match(/^Bearer (ncl_nfse_[A-Za-z0-9_-]{43})$/i)?.[1];
  if (!token) return null;
  await connectToDatabase();
  const profile = await fiscalProfiles().findOne({
    _id: /^company:[a-f0-9]{24}$/, enabled: true,
    apiDigest: digestFiscalToken(token), apiExpiresAt: { $gt: new Date() },
  }, { projection: { _id: 1, issuerCnpj: 1 } });
  return profile && await companyAccess(profile._id, profile.issuerCnpj, true);
}

export async function fiscalAccessForSession(session: Awaited<ReturnType<typeof clientSession>>) {
  if (session?.admin) return { admin: true, profileId: "billing", certificatePrefix: "", issuerCnpj: undefined, token: false };
  const companyId = session?.user.companyId;
  if (!companyId) return null;
  const profileId = `company:${companyId}`;
  const profile = await fiscalProfiles().findOne({ _id: profileId, enabled: true }, { projection: { issuerCnpj: 1 } });
  return profile && await companyAccess(profileId, profile.issuerCnpj, false);
}

async function companyAccess(profileId: string, issuerCnpj: string, token: boolean) {
  if (!/^\d{14}$/.test(issuerCnpj) ||
      !await Company.exists({ _id: profileId.slice("company:".length), cnpjs: issuerCnpj })) return null;
  return { admin: false, profileId, certificatePrefix: `${profileId}:${issuerCnpj}:`, issuerCnpj, token };
}
