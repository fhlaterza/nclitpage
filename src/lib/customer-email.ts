export function customerEmailConfigured() {
  return Boolean(process.env.RESEND_API_KEY?.trim() && process.env.NCL_MAIL_FROM?.trim());
}

export async function sendCustomerEmail(email: string, kind: "received" | "approved", idempotencyKey: string, temporary?: string) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.NCL_MAIL_FROM;
  if (!apiKey || !from) throw new Error("E-mail sem configuração");
  const origin = new URL(process.env.NCL_APP_URL || "https://nclit.com.br").origin;
  const logo = new URL("/images/logo.jpeg", origin).href;
  const activate = new URL("/ativar", origin).href;
  const message = kind === "received"
    ? "Recebemos seu cadastro com sucesso. Após a validação, você receberá a senha temporária por e-mail."
    : "Seu cadastro foi aprovado. Use a senha temporária abaixo em até 24 horas para criar sua senha definitiva.";
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    signal: AbortSignal.timeout(10000),
    body: JSON.stringify({
      from, to: [email],
      subject: kind === "received" ? "Cadastro recebido | NCL IT" : "Seu acesso à NCL IT",
      text: message + (temporary ? "\nSenha temporária: " + temporary + "\n" + activate : ""),
      html: `<img src="${logo}" alt="NCL IT" width="72" height="72"><p>${message}</p>` +
        (temporary ? `<p>Senha temporária: <strong>${temporary}</strong></p><p><a href="${activate}">Criar minha senha</a></p>` : ""),
    }),
  });
  if (!response.ok) throw new Error("Falha no envio de e-mail");
}
