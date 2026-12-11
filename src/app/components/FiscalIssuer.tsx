"use client";

import { companyUrl } from "@/lib/company-url";
import { useState, type FormEvent } from "react";
import { issuerFields, type IssuerSettings } from "@/lib/nfse-profile";
import styles from "./CustomerArea.module.css";

export default function FiscalIssuer({ issuer, cnpj, companyId, onSave }: {
  companyId?: string;
  issuer?: IssuerSettings; cnpj?: string; onSave: (issuer: IssuerSettings) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { confirmSimples, ...fields } = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(companyUrl("/api/nfse/issuer", companyId), {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...fields, confirmSimples: confirmSimples === "on" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      onSave(result.issuer);
      setMessage("Dados do emissor salvos.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  }

  return <section className={styles.panel}>
    <h3>Dados do emissor</h3>
    <p>CNPJ {cnpj}</p>
    <form className={styles.form} onSubmit={save}>
      <fieldset className={styles.stack} disabled={busy}>
        {(Object.keys(issuerFields) as (keyof IssuerSettings)[]).map(name => {
          const field = issuerFields[name];
          return <label key={name}>{field.label}<input name={name} inputMode={name === "simplesRate" ? "decimal" : "numeric"}
            pattern={field.pattern} required={!("optional" in field)} defaultValue={issuer?.[name]} /></label>;
        })}
        <label><input type="checkbox" name="confirmSimples" required defaultChecked={!!issuer} />
          Confirmo que esta configuração é para ME ou EPP do Simples Nacional, com tributos federais e ISS apurados pelo Simples, sem retenção de ISS e sem regime especial.
        </label>
        <button>Salvar dados fiscais</button>
      </fieldset>
    </form>
    {message && <p role="status">{message}</p>}
  </section>;
}
