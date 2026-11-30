import { NextRequest } from "next/server";
import mongoose from "mongoose";
import User from "@/models/User";
import { connectToDatabase } from "@/lib/db";
import { verifyToken } from "@/lib/auth-node";

export const CLIENT_COOKIE = "ncl_session";

export async function clientSession(request: NextRequest) {
  const token = request.cookies.get(CLIENT_COOKIE)?.value;
  if (!token) return null;
  let id: unknown;
  try {
    const decoded = verifyToken(token);
    id = typeof decoded === "object" ? decoded.id : undefined;
  } catch {
    return null;
  }
  if (typeof id !== "string" || !mongoose.isValidObjectId(id)) return null;
  await connectToDatabase();
  const user = await User.findById(id).select("email fullName status companyId");
  if (!user || (user.status && user.status !== "active")) return null;
  const admin = !user.status && user.email.toLowerCase() === process.env.NCL_ADMIN_EMAIL?.trim().toLowerCase();
  return { user, admin };
}
