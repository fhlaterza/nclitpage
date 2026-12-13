import { customerEmailCredentials } from "./customer-email-settings";

export class CustomerEmailError extends Error {}

export async function sendCustomerEmail(email: string, kind: "received" | "approved" | "test", idempotencyKey: string, temporary?: string) {
  const credentials = await customerEmailCredentials();
  if (!credentials) throw new CustomerEmailError("E-mail sem configuração");
  const { from } = credentials;
  const origin = new URL(process.env.NCL_APP_URL || "https://nclit.com.br").origin;
  const logo = new URL("/images/logo.jpeg", origin).href;
  const activate = new URL("/ativar", origin).href;
  const message = kind === "test" ? "O serviço de e-mail da Área do Cliente enviou esta mensagem de teste."
    : kind === "received"
    ? "Recebemos seu cadastro com sucesso. Após a validação, você receberá a senha temporária por e-mail."
    : "Seu cadastro foi aprovado. Use a senha temporária abaixo em até 24 horas para criar sua senha definitiva.";
  const subject = kind === "test" ? "Teste de e-mail | NCL IT" : kind === "received" ? "Cadastro recebido | NCL IT" : "Seu acesso à NCL IT";
  const html = `<img src="${logo}" alt="NCL IT" width="72" height="72"><p>${message}</p>` +
    (temporary ? `<p>Senha temporária: <strong>${temporary}</strong></p><p><a href="${activate}">Criar minha senha</a></p>` : "");

  if (credentials.provider === "zoho") {
    const tokenResponse = await fetch(credentials.accountsHost + "/oauth/v2/token", {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "refresh_token",
        client_id: credentials.clientId,
        client_secret: credentials.clientSecret,
        refresh_token: credentials.refreshToken,
      }),
      signal: AbortSignal.timeout(10000),
      redirect: "error",
    });
    if (!tokenResponse.ok) throw new CustomerEmailError("Falha na autenticação do Zoho Mail");
    const token: { access_token?: unknown } = await tokenResponse.json();
    if (typeof token.access_token !== "string" || !token.access_token) throw new CustomerEmailError("Falha na autenticação do Zoho Mail");
    const response = await fetch(`${credentials.mailHost}/api/accounts/${credentials.accountId}/messages`, {
      method: "POST",
      headers: { Authorization: "Zoho-oauthtoken " + token.access_token, "Content-Type": "application/json" },
      body: JSON.stringify({ fromAddress: from, toAddress: email, subject, content: html, mailFormat: "html" }),
      signal: AbortSignal.timeout(10000),
      redirect: "error",
    });
    if (!response.ok) {
      throw new CustomerEmailError(`O Zoho Mail recusou o envio (HTTP ${response.status}). Confira o ID da caixa postal e a permissão para enviar pelo endereço do grupo.`);
    }
    return;
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + credentials.apiKey, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    signal: AbortSignal.timeout(10000),
    body: JSON.stringify({
      from, to: [email],
      subject,
      text: message + (temporary ? "\nSenha temporária: " + temporary + "\n" + activate : ""),
      html,
    }),
  });
  if (!response.ok) throw new CustomerEmailError("O Resend recusou o envio. Confira a chave e o remetente autorizado.");
}
