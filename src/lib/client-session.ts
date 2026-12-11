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
  return !user.status && user.email.toLowerCase() === process.env.NCL_ADMIN_EMAIL?.trim().toLowerCase();
}

export function adminSessionProof(passwordHash: string) {
  return createHmac("sha256", process.env.JWT_SECRET!).update("ncl-admin-session:").update(passwordHash).digest("hex");
}

export async function userAccess(user: { accessProfileId?: string | null; email: string; status?: string | null }) {
  if (isAdministrator(user)) return { owner: true, admin: true, permissions: defaultPermissions("ncl") };
  if (!user.accessProfileId) return { owner: false, admin: false, permissions: defaultPermissions("company") };
  const role = await portalProfiles().findOne({ _id: user.accessProfileId });
  if (!role || (role.scope !== "ncl" && role.scope !== "company")) return { owner: false, admin: false, permissions: [] };
  return { owner: false, admin: role.scope === "ncl", permissions: parsePermissions(role.permissions, role.scope) ?? [] };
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
  const user = await User.findById(id).select("email fullName status companyId accessProfileId password");
  if (!user || (user.status && user.status !== "active")) return null;
  const access = await userAccess(user);
  if (access.admin && (typeof proof !== "string" || !/^[0-9a-f]{64}$/.test(proof)
    || !timingSafeEqual(Buffer.from(proof, "hex"), Buffer.from(adminSessionProof(user.password), "hex")))) return null;
  const { email, fullName, companyId } = user;
  return { user: { email, fullName, companyId, _id: user._id }, ...access };
}
