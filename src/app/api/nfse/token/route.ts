import { canAccess } from "@/lib/client-session";
import { randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import { digestFiscalToken, ensureFiscalCompany, fiscalAccess, fiscalProfiles } from "@/lib/nfse-access";

const reply = (body: object, status = 200) => Response.json(body, {
  status, headers: { "Cache-Control": "no-store" },
});

export async function POST(request: NextRequest) {
  const access = await fiscalAccess(request);
  if (!access?.issuerCnpj || !access.apiEnabled || !canAccess(access, "api") || request.headers.get("sec-fetch-site") !== "same-origin") {
    return reply({ error: "Acesso restrito à empresa emissora." }, 403);
  }
  const input = await request.json().catch(() => null);
  const filter = { _id: access.profileId, issuerCnpj: access.issuerCnpj };
  if (input?.action === "revoke") {
    await fiscalProfiles().updateOne(filter, { $unset: { apiDigest: "", apiExpiresAt: "", apiOwnerId: "" } });
    return reply({ revoked: true });
  }
  if (input?.action !== "rotate") return reply({ error: "Operação inválida." }, 400);

  await ensureFiscalCompany(access.profileId, access.issuerCnpj);
  const token = "ncl_nfse_" + randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + 90 * 86400_000);
  const result = await fiscalProfiles().updateOne(filter, {
    $set: { apiDigest: digestFiscalToken(token), apiExpiresAt: expiresAt, apiOwnerId: access.userId },
  });
  return result.matchedCount ? reply({ token, expiresAt }, 201) : reply({ error: "Perfil fiscal indisponível." }, 409);
}
