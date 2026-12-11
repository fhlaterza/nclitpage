import { createHash } from "node:crypto";
import { connectToDatabase } from "@/lib/db";
import mongoose from "mongoose";
import type { NextRequest } from "next/server";
import Company from "@/models/CustomerCompany";
import User from "@/models/User";
import type { Permission } from "./portal-permissions";
import { clientSession, userAccess } from "@/lib/client-session";
import type { BillingProfile } from "@/lib/nfse-profile";

export const fiscalProfiles = () => mongoose.connection.db!.collection<BillingProfile & { _id: string; enabled?: boolean; apiDigest?: string; apiExpiresAt?: Date; apiOwnerId?: string }>("nfseSettings");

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
  }, { projection: { _id: 1, issuerCnpj: 1, apiOwnerId: 1 } });
  if (!profile?.apiOwnerId || !mongoose.isValidObjectId(profile.apiOwnerId)) return null;
  const user = await User.findById(profile.apiOwnerId).select("email status companyId accessProfileId");
  if (!user || user.status !== "active" || "company:" + user.companyId !== profile._id) return null;
  const access = await userAccess(user);
  return access.admin ? null : companyAccess(profile._id, profile.issuerCnpj, true, access.permissions, user.id);
}

export async function fiscalAccessForSession(session: Awaited<ReturnType<typeof clientSession>>) {
  if (!session) return null;
  if (session.admin) return { admin: true, profileId: "billing", certificatePrefix: "", issuerCnpj: undefined,
    token: false, permissions: session.permissions, userId: String(session.user._id) };
  const companyId = session?.user.companyId;
  if (!companyId) return null;
  const profileId = `company:${companyId}`;
  const profile = await fiscalProfiles().findOne({ _id: profileId, enabled: true }, { projection: { issuerCnpj: 1 } });
  return profile && await companyAccess(profileId, profile.issuerCnpj, false, session.permissions, String(session.user._id));
}

async function companyAccess(profileId: string, issuerCnpj: string, token: boolean, permissions: Permission[], userId: string) {
  if (!/^\d{14}$/.test(issuerCnpj) ||
      !await Company.exists({ _id: profileId.slice("company:".length), cnpjs: issuerCnpj })) return null;
  return { admin: false, profileId, certificatePrefix: `${profileId}:${issuerCnpj}:`, issuerCnpj, token, permissions, userId };
}
