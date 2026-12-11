import { canAccess } from "@/lib/client-session";
import type { NextRequest } from "next/server";
import { ensureFiscalCompany, fiscalAccess, fiscalProfiles } from "@/lib/nfse-access";
import { parseIssuerSettings } from "@/lib/nfse-profile";

export async function PATCH(request: NextRequest) {
  const access = await fiscalAccess(request);
  if (!access?.issuerCnpj || !canAccess(access, "issuer") || request.headers.get("sec-fetch-site") !== "same-origin") {
    return Response.json({ error: "Acesso restrito à empresa emissora." }, { status: 403 });
  }
  const input = await request.json().catch(() => null);
  const issuerSettings = input && input.confirmSimples === true ? parseIssuerSettings(input) : null;
  if (!issuerSettings) {
    return Response.json({ error: "Confira os dados fiscais e confirme o enquadramento da emissão." }, { status: 400 });
  }
  await ensureFiscalCompany(access.profileId, access.issuerCnpj);
  const result = await fiscalProfiles().updateOne({
    _id: access.profileId, issuerCnpj: access.issuerCnpj,
  }, { $set: { issuerSettings, municipalRegistration: issuerSettings.municipalRegistration } });
  return result.matchedCount ? Response.json({ issuer: issuerSettings }) :
    Response.json({ error: "Perfil fiscal indisponível." }, { status: 409 });
}
