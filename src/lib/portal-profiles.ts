import mongoose from "mongoose";
import type { Permission, Scope } from "./portal-permissions";

export type PortalProfile = { _id: string; name: string; scope: Scope; permissions: Permission[] };

export const portalProfiles = () => mongoose.connection.db!.collection<PortalProfile>("portalAccessProfiles");
