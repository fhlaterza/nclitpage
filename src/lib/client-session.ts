import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest } from "next/server";
import mongoose from "mongoose";
import User from "@/models/User";
import { connectToDatabase } from "@/lib/db";
import { verifyToken } from "@/lib/auth-node";

import { defaultPermissions, hasPermission, parsePermissions, type Permission } from "./portal-permissions";
import { portalProfiles } from "./portal-profiles";

export const CLIENT_COOKIE = "ncl_session";

export function isAdministrator(user: { email: string; status?: string | null }) {
  const email = user.email.trim().toLowerCase();
  return !!email && (process.env.NCL_ADMIN_EMAIL ?? "")
    .split(/[,\n]/)
    .some(address => address.trim().toLowerCase() === email);
}

export function adminSessionProof(passwordHash: string) {
  return createHmac("sha256", process.env.JWT_SECRET!).update("ncl-admin-session:").update(passwordHash).digest("hex");
}

export async function userAccess(user: { accessProfileId?: string | null; email: string; status?: string | null }) {
  if (!user.status && isAdministrator(user)) return { owner: true, admin: true, permissions: defaultPermissions("ncl") };
  if (!user.accessProfileId) return { owner: false, admin: false, permissions: defaultPermissions("company").filter(permission => permission !== "accessCompanies") };
  const role = await portalProfiles().findOne({ _id: user.accessProfileId });
  if (!role || (role.scope !== "ncl" && role.scope !== "company")) return { owner: false, admin: false, permissions: [] };
  const admin = role.scope === "ncl";
  const owner = admin && user.status === "active" && isAdministrator(user);
  return { owner, admin, permissions: owner ? defaultPermissions("ncl") : parsePermissions(role.permissions, role.scope) ?? [] };
}

export function canAccess(session: { permissions: Permission[] }, permission: Permission) {
  return hasPermission(session.permissions, permission);
}

export async function clientSession(request: NextRequest) {
  const token = request.cookies.get(CLIENT_COOKIE)?.value;
  if (!token) return null;
  let id: unknown;
  let proof: unknown;
  try {
    const decoded = verifyToken(token);
    id = typeof decoded === "object" ? decoded.id : undefined;
    proof = typeof decoded === "object" ? decoded.adminProof : undefined;
  } catch {
    return null;
  }
  if (typeof id !== "string" || !mongoose.isValidObjectId(id)) return null;
  await connectToDatabase();
  const user = await User.findById(id).select("email fullName status companyId companyIds accessProfileId password");
  if (!user || (user.status && user.status !== "active")) return null;
  const access = await userAccess(user);
  if (access.admin && (typeof proof !== "string" || !/^[0-9a-f]{64}$/.test(proof)
    || !timingSafeEqual(Buffer.from(proof, "hex"), Buffer.from(adminSessionProof(user.password), "hex")))) return null;
  const { email, fullName, companyId, companyIds } = user;
  return { user: { email, fullName, companyId, companyIds, _id: user._id }, ...access };
}


export function linkedCompanies(user: { companyId?: unknown; companyIds?: unknown[] | null }) {
  return [...new Set((user.companyIds ?? [user.companyId]).filter(Boolean).map(String))];
}

export function requestedCompany(request: NextRequest, user: Parameters<typeof linkedCompanies>[0]) {
  const linked = linkedCompanies(user);
  const selected = request.nextUrl.searchParams.get("empresa");
  if (selected !== null) return linked.includes(selected) ? selected : null;
  return linked.length === 1 ? linked[0] : null;
}
