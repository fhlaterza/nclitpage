import { canAccess } from "@/lib/client-session";
import { NextRequest, NextResponse } from "next/server";
import { fiscalAccess, fiscalProfiles } from "@/lib/nfse-access";
import { certificateInfo, certificateUploadEnabled, loadCertificate, readPfx, saveCertificate } from "@/lib/nfse-certificate";
import { configuredCertificate, fiscalEnvironment } from "@/lib/nfse-gateway";

const limit = 256 * 1024;
const json = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(request: NextRequest) {
  const access = await fiscalAccess(request);
  if (!access || !canAccess(access, "certificate")) return json({ error: "Acesso fiscal indisponivel." }, 403);
  const environment = fiscalEnvironment();
  try {
    const stored = environment && await loadCertificate(access.certificatePrefix + environment);
    const pem = stored?.certificate || (access.admin ? configuredCertificate() : undefined);
    return json({ environment, uploadEnabled: !!environment && certificateUploadEnabled(),
      certificate: pem ? { ...certificateInfo(pem), source: stored ? "upload" : "environment" } : null });
  } catch {
    return json({ error: "Não foi possível ler o certificado ativo. Verifique a configuração do servidor." }, 503);
  }
}

export async function POST(request: NextRequest) {
  const access = await fiscalAccess(request);
  if (!access || !canAccess(access, "certificate")) return json({ error: "Acesso fiscal indisponivel." }, 403);
  if (request.headers.get("sec-fetch-site") !== "same-origin") return json({ error: "Origem da solicitação inválida." }, 403);
  const environment = fiscalEnvironment();
  if (!environment || !certificateUploadEnabled()) return json({ error: "O ambiente ou a chave de proteção do certificado ainda não foi configurado." }, 503);
  if (Number(request.headers.get("content-length")) > limit + 8192) return json({ error: "O arquivo excede 256 KB." }, 413);
  const data = await request.formData().catch(() => null);
  const file = data?.get("pfx");
  const password = data?.get("password");
  if (!(file instanceof File) || !/\.(?:pfx|p12)$/i.test(file.name) || file.size < 1 || file.size > limit ||
      typeof password !== "string" || password.length < 1 || password.length > 256) {
    return json({ error: "Informe um arquivo PFX ou P12 de até 256 KB e a senha." }, 400);
  }
  if (data?.get("environment") !== environment) return json({ error: "O ambiente mudou. Reabra o cadastro." }, 409);

  const profile = access.issuerCnpj ? { issuerCnpj: access.issuerCnpj } : await fiscalProfiles().findOne({ _id: access.profileId }, {
    projection: { issuerCnpj: 1 },
  });
  if (typeof profile?.issuerCnpj !== "string" || !/^\d{14}$/.test(profile.issuerCnpj)) {
    return json({ error: "O CNPJ emissor da empresa ainda não está configurado." }, 503);
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  let details: ReturnType<typeof certificateInfo>;
  try {
    const parsed = readPfx(bytes, password);
    if (parsed.cnpj !== profile.issuerCnpj) return json({ error: "O CNPJ do certificado não corresponde ao emissor cadastrado para a empresa." }, 400);
    details = certificateInfo(parsed.certificate);
    if (details.status !== "valid") return json({ error: "O certificado está fora do prazo de validade." }, 400);
  } catch {
    return json({ error: "Não foi possível abrir o certificado. Confira o arquivo PFX e a senha." }, 400);
  }
  try {
    await saveCertificate(access.certificatePrefix + environment, bytes, password);
    return json({ environment, uploadEnabled: true, certificate: { ...details, source: "upload" } });
  } catch {
    return json({ error: "Não foi possível confirmar a gravação. Atualize a consulta antes de reenviar." }, 503);
  }
}
