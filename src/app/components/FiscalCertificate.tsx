"use client";

import { companyUrl } from "@/lib/company-url";
import { useEffect, useState, type FormEvent } from "react";
import styles from "./CustomerArea.module.css";

type CertificateData = {
  environment: "production" | "test" | null;
  uploadEnabled: boolean;
  certificate: {
    subject: string; issuer: string; validFrom: string; validTo: string;
    source: "upload" | "environment"; status: "valid" | "expired" | "notYetValid";
  } | null;
};

const endpoint = "/api/nfse/certificate";
const date = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const status = { valid: "Dentro da validade", expired: "Expirado", notYetValid: "Validade ainda não iniciada" };

export default function FiscalCertificate({ companyId, onUpload }: { companyId?: string; onUpload?: () => void }) {
  const scopedEndpoint = companyUrl(endpoint, companyId);
  const [data, setData] = useState<CertificateData>();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(scopedEndpoint, { cache: "no-store", signal: controller.signal }).then(async response => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Falha ao consultar o certificado.");
      if (!controller.signal.aborted) setData(result);
    }).catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [scopedEndpoint]);

  async function replaceCertificate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = new FormData(form);
    body.set("environment", data?.environment ?? "");
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(scopedEndpoint, { method: "POST", body });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Falha ao salvar o certificado.");
      setData(result);
      onUpload?.();
      setMessage("Certificado salvo para as próximas emissões e consultas.");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Não foi possível confirmar a atualização.");
    } finally {
      form.reset();
      setBusy(false);
    }
  }

  return <section className={`${styles.panel} ${styles.stack}`}>
    <h3>Certificado digital da NCL</h3>
    {!data && !error && <p role="status">Consultando certificado ativo…</p>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {message && <p role="status">{message}</p>}
    {data && <>
      <p>{data.environment === "production" ? "Produção" : data.environment === "test" ? "Homologação" : "Ambiente fiscal indefinido"}</p>
      {data.certificate ? <dl>
        <dt>Titular</dt><dd>{data.certificate.subject}</dd>
        <dt>Autoridade emissora</dt><dd>{data.certificate.issuer}</dd>
        <dt>Válido de</dt><dd>{date.format(new Date(data.certificate.validFrom))}</dd>
        <dt>Expiração</dt><dd>{date.format(new Date(data.certificate.validTo))} (Brasília)</dd>
        <dt>Situação</dt><dd>{status[data.certificate.status]}</dd>
        <dt>Origem</dt><dd>{data.certificate.source === "upload" ? "Cadastro da NCL" : "Configuração do servidor"}</dd>
      </dl> : <p>Nenhum certificado ativo neste ambiente.</p>}
      {data.uploadEnabled ? <form className={styles.form} onSubmit={event => void replaceCertificate(event)}>
        <fieldset className={styles.stack} disabled={busy}>
          <label>Certificado A1 <input name="pfx" type="file" accept=".pfx,.p12" required /></label>
          <label>Senha do certificado <input name="password" type="password" autoComplete="off" required maxLength={256} /></label>
          <button type="submit">{data.certificate ? "Substituir certificado ativo" : "Cadastrar certificado"}</button>
        </fieldset>
      </form> : <p>O upload exige um ambiente fiscal e uma chave de proteção configurados no servidor.</p>}
    </>}
  </section>;
}
