import { createHash } from "node:crypto";
import { connectToDatabase } from "@/lib/db";
import mongoose from "mongoose";
import type { NextRequest } from "next/server";
import Company from "@/models/CustomerCompany";
import User from "@/models/User";
import type { Permission } from "./portal-permissions";
import { clientSession, linkedCompanies, requestedCompany, userAccess } from "@/lib/client-session";
import type { BillingProfile } from "@/lib/nfse-profile";

export const fiscalProfiles = () => mongoose.connection.db!.collection<BillingProfile & { _id: string; enabled?: boolean; apiDigest?: string; apiExpiresAt?: Date; apiOwnerId?: string }>("nfseSettings");

export function digestFiscalToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function fiscalAccess(request: NextRequest, allowToken = false) {
  const header = request.headers.get("authorization");
  if (header === null) return fiscalAccessForSession(await clientSession(request), request);
  const token = allowToken && header.match(/^Bearer (ncl_nfse_[A-Za-z0-9_-]{43})$/i)?.[1];
  if (!token) return null;
  await connectToDatabase();
  const profile = await fiscalProfiles().findOne({
    _id: /^company:[a-f0-9]{24}$/, apiDigest: digestFiscalToken(token), apiExpiresAt: { $gt: new Date() },
  }, { projection: { _id: 1, issuerCnpj: 1, apiOwnerId: 1 } });
  if (!profile?.apiOwnerId || !mongoose.isValidObjectId(profile.apiOwnerId)) return null;
  const user = await User.findById(profile.apiOwnerId).select("email status companyId companyIds accessProfileId");
  if (!user || (user.status && user.status !== "active") || !linkedCompanies(user).some(id => "company:" + id === profile._id)) return null;
  const access = await userAccess(user);
  return companyAccess(profile._id, profile.issuerCnpj, true, access.permissions, user.id);
}

export async function fiscalAccessForSession(session: Awaited<ReturnType<typeof clientSession>>, request: NextRequest) {
  if (!session) return null;
  const companyId = requestedCompany(request, session.user);
  const legacy = (apiEnabled = true) => ({
    admin: true, profileId: "billing", certificatePrefix: "", issuerCnpj: undefined,
    token: false, apiEnabled, permissions: session.permissions, userId: String(session.user._id),
  });
  if (!companyId) {
    if (session.owner && !request.nextUrl.searchParams.has("empresa") && !linkedCompanies(session.user).length) return legacy();
    return null;
  }
  const [company, ncl, profile] = await Promise.all([
    Company.findById(companyId).select("cnpjs apiEnabled").lean(),
    fiscalProfiles().findOne({ _id: "billing" }, { projection: { issuerCnpj: 1 } }),
    fiscalProfiles().findOne({ _id: "company:" + companyId }, { projection: { issuerCnpj: 1 } }),
  ]);
  if (!company) return null;
  if (ncl?.issuerCnpj && company.cnpjs.includes(ncl.issuerCnpj)) return session.admin ? legacy(company.apiEnabled !== false) : null;
  const issuer = profile?.issuerCnpj ?? company.cnpjs.find(cnpj => /^\d{14}$/.test(cnpj));
  if (!issuer || !company.cnpjs.includes(issuer)) return null;
  return companyAccess("company:" + companyId, issuer, false, session.permissions, String(session.user._id));
}

export async function ensureFiscalCompany(profileId: string, issuerCnpj: string) {
  await fiscalProfiles().updateOne({ _id: profileId }, {
    $setOnInsert: { issuerCnpj, customers: [], municipalRegistration: "", enabled: true },
  }, { upsert: true });
}

async function companyAccess(profileId: string, issuerCnpj: string, token: boolean, permissions: Permission[], userId: string) {
  if (!/^\d{14}$/.test(issuerCnpj)) return null;
  const company = await Company.findOne({ _id: profileId.slice("company:".length), cnpjs: issuerCnpj }).select("apiEnabled").lean();
  if (!company || (token && company.apiEnabled === false)) return null;
  return { admin: false, profileId, apiEnabled: company.apiEnabled !== false, certificatePrefix: `${profileId}:${issuerCnpj}:`, issuerCnpj, token, permissions, userId };
}
