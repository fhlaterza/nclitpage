"use client";

import { companyUrl } from "@/lib/company-url";
import { useEffect, useRef, useState } from "react";
import "swagger-ui-dist/swagger-ui.css";
import styles from "./CustomerArea.module.css";

export default function FiscalApi({ admin, companyId }: { admin: boolean; companyId?: string }) {
  const swagger = useRef<HTMLDivElement>(null);
  const [message, setMessage] = useState("");
  const [token, setToken] = useState<{ token: string; expiresAt: string }>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const node = swagger.current;
    if (!node) return;
    let active = true;
    void import("swagger-ui-dist/swagger-ui-bundle.js").then(({ default: render }) => {
      if (!active) return;
      render({ domNode: node, url: companyUrl("/api/nfse/openapi", companyId), supportedSubmitMethods: [],
        validatorUrl: null, persistAuthorization: false, queryConfigEnabled: false });
    }).catch(() => { if (active) setMessage("Não foi possível abrir o Swagger. Use o link da especificação OpenAPI."); });
    return () => { active = false; node.replaceChildren(); };
  }, [companyId]);

  async function changeToken(action: "rotate" | "revoke") {
    const prompt = action === "rotate" ? "Gerar um token e desativar o anterior, se existir?" : "Revogar o token da empresa?";
    if (!window.confirm(prompt)) return;
    setBusy(true);
    setMessage("");
    setToken(undefined);
    try {
      const response = await fetch(companyUrl("/api/nfse/token", companyId), {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      if (action === "rotate") setToken(result);
      else setMessage("Token revogado.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível concluir a operação.");
    } finally {
      setBusy(false);
    }
  }

  return <section className={styles.panel}>
    <h3>{admin ? "API de NFS-e da NCL" : "API e Swagger"}</h3>
    {!admin && <p>Envie o token no cabeçalho <code>Authorization: Bearer SEU_TOKEN</code>. Há um token por empresa, válido por 90 dias.</p>}
    <div className={styles.rows}>
      {!admin && <><button type="button" disabled={busy} onClick={() => void changeToken("rotate")}>Gerar novo token</button>
      <button type="button" disabled={busy} onClick={() => void changeToken("revoke")}>Revogar token</button></>}
      <a href={companyUrl("/api/nfse/openapi", companyId)} target="_blank" rel="noreferrer">Abrir especificação OpenAPI</a>
    </div>
    {token && <div className={styles.form}>
      <label>Copie agora. O token aparece apenas nesta tela.<input readOnly value={token.token}
        onFocus={event => event.currentTarget.select()} /></label>
      <p>Válido até {new Date(token.expiresAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} (Brasília).</p>
    </div>}
    {message && <p role="status">{message}</p>}
    <div ref={swagger} />
  </section>;
}
