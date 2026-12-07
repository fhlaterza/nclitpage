"use client";

import { useEffect, useState } from "react";
import { businessDate, descriptionFor, previousMonth, type BillingCustomer } from "@/lib/nfse-profile";
import styles from "./CustomerArea.module.css";

type Entry = { customer: string; reference: string; state: "issued" | "rejected" | "pending"; accessKey?: string; error?: string };
type History = { environment: "test" | "production" | null; records: Entry[]; customers: BillingCustomer[] };

async function loadHistory(): Promise<History> {
  const response = await fetch("/api/nfse", { cache: "no-store" });
  if (!response.ok) throw new Error("Não foi possível carregar as emissões.");
  return response.json();
}

export default function ServiceInvoices() {
  const [customer, setCustomer] = useState("");
  const [reference, setReference] = useState(() => previousMonth(businessDate()));
  const [due, setDue] = useState("");
  const [amount, setAmount] = useState("");
  const [hours, setHours] = useState("");
  const [rate, setRate] = useState("");
  const [description, setDescription] = useState("");
  const [history, setHistory] = useState<History>();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState("");
  const [descriptionMessage, setDescriptionMessage] = useState("");
  const [recoveryKeys, setRecoveryKeys] = useState<Record<string, string>>({});
  const customers = history?.customers ?? [];
  const selected = customers.find(item => item.cnpj === customer);
  const variable = selected?.hourlyRate != null;
  const grossUp = selected?.grossUp ?? 0;
  const gross = Number(hours) * Number(rate) / (1 - grossUp);

  function selectCustomer(item: BillingCustomer) {
    setCustomer(item.cnpj);
    setAmount(item.fixedAmount?.toFixed(2) ?? "");
    setRate(item.hourlyRate?.toString() ?? "");
    setDescription(descriptionFor(item, reference, due));
    setDescriptionMessage("");
  }
  const locked = history?.records.some(entry => entry.customer === customer && entry.reference === reference && entry.state !== "rejected");

  function updateTemplate(nextReference: string, nextDue: string) {
    if (selected && nextReference && description === descriptionFor(selected, reference, due)) {
      setDescription(descriptionFor(selected, nextReference, nextDue));
    }
    setReference(nextReference);
    setDue(nextDue);
  }

  useEffect(() => {
    let active = true;
    void loadHistory().then(data => {
      if (!active) return;
      setHistory(data);
      const item = data.customers[0];
      if (!item) return;
      const initialReference = previousMonth(businessDate());
      setCustomer(item.cnpj);
      setReference(initialReference);
      setAmount(item.fixedAmount?.toFixed(2) ?? "");
      setRate(item.hourlyRate?.toString() ?? "");
      setDescription(descriptionFor(item, initialReference, ""));
    }).catch((error: Error) => {
      if (active) setMessage(error.message);
    });
    return () => { active = false; };
  }, []);

  async function send(body: object) {
    setBusy(true);
    setConfirm(false);
    setMessage("");
    try {
      const response = await fetch("/api/nfse", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const result = await response.json();
      setMessage(response.ok ? `NFS-e autorizada. Chave: ${result.accessKey}` : result.error);
      setHistory(await loadHistory());
    } catch {
      setMessage("Falha de comunicação. Atualize o histórico antes de transmitir novamente.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.stack}>
      <h2>Emissão de NFS-e</h2>
      {history && <p>{history.environment === "production" ? "Produção · emissão fiscal" :
        history.environment === "test" ? "Ambiente de testes · sem valor fiscal" :
        "Transmissão indisponível até a configuração do certificado digital e do ambiente."}</p>}
      {selected ? <form className={styles.form} onSubmit={event => { event.preventDefault(); setConfirm(true); }}>
        <fieldset className={styles.stack} disabled={busy || confirm}>
          <label>Tomador por CNPJ <select value={customer} onChange={event => {
            const item = customers.find(entry => entry.cnpj === event.target.value);
            if (item) selectCustomer(item);
          }}>
            {customers.map(item => <option key={item.cnpj} value={item.cnpj}>{item.name} · {item.cnpj}</option>)}
          </select></label>
          <p>{selected.schedule} · {selected.phone} · {selected.email}</p>
          <label>Mês de referência do serviço <input type="month" required value={reference}
            max={businessDate().slice(0, 7)} onChange={event => updateTemplate(event.target.value, due)} /></label>
          <p>Competência fiscal igual à data da emissão em Brasília.</p>
          {variable && <>
            <label>Vencimento na descrição <input type="date" value={due} onChange={event => updateTemplate(reference, event.target.value)} /></label>
            <div className={styles.rows}>
              <label>Horas <input type="number" min="0" step="0.01" value={hours} onChange={event => setHours(event.target.value)} /></label>
              <label>Valor por hora (R$) <input type="number" min="0" step="0.01" value={rate} onChange={event => setRate(event.target.value)} /></label>
              <button type="button" disabled={!Number.isFinite(gross) || gross <= 0} onClick={() => setAmount(gross.toFixed(2))}>
                Calcular com {grossUp.toLocaleString("pt-BR", { style: "percent", minimumFractionDigits: 2 })}
              </button>
            </div>
          </>}
          <label>Valor a emitir (R$) <input required type="number" min="0.01" max="99999999999.99" step="0.01" value={amount}
            onChange={event => setAmount(event.target.value)} /></label>
          <label>Descrição do serviço <textarea required rows={7} maxLength={2000} value={description}
            onChange={event => { setDescription(event.target.value); setDescriptionMessage(""); }} /></label>
          <button type="button" disabled={!reference} onClick={() => {
            const template = descriptionFor(selected, reference, due);
            setDescriptionMessage(description === template ? "A descrição padrão já está aplicada." : "Descrição padrão aplicada.");
            setDescription(template);
          }}>
            Aplicar descrição do cliente
          </button>
          {descriptionMessage && <p role="status">{descriptionMessage}</p>}
          <button type="submit">Revisar transmissão</button>
        </fieldset>
        {confirm && <div className={styles.stack}>
          <p>{selected.name} · {reference} · {Number(amount).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</p>
          <p style={{ whiteSpace: "pre-wrap" }}>{description}</p>
          {!history?.environment && <p>Configure o certificado e o ambiente para transmitir.</p>}
          {locked && <p>Já existe uma emissão autorizada ou pendente para este tomador e mês.</p>}
          <button type="button" disabled={!history?.environment || locked} onClick={() => void send({
            action: "issue", environment: history?.environment, customer, reference, amount: Math.round(Number(amount) * 100), description,
          })}>Confirmar transmissão</button>
          <button type="button" onClick={() => setConfirm(false)}>Voltar para edição</button>
        </div>}
      </form> : history && <p>Cadastro fiscal e tomadores indisponíveis.</p>}
      {message && <p role="status">{message}</p>}
      {!!history?.records.length && <div className={styles.stack}>
        <h3>Histórico de emissões</h3>
        {history.records.map(entry => <div className={styles.rows} key={entry.customer + entry.reference}>
          <span>{customers.find(item => item.cnpj === entry.customer)?.name} · {entry.reference}</span>
          {entry.state === "issued" && entry.accessKey && <>
            <a href={`/api/nfse?format=xml&key=${entry.accessKey}`}>Baixar XML</a>
            <a href={`/api/nfse?format=pdf&key=${entry.accessKey}`}>Baixar espelho em PDF</a>
          </>}
          {entry.state === "rejected" && <span>Rejeitada · {entry.error}</span>}
          {entry.state === "pending" && <>
            <label>Chave de acesso do portal (opcional) <input
              value={recoveryKeys[entry.customer + entry.reference] ?? ""}
              maxLength={50}
              disabled={busy || confirm}
              onChange={event => setRecoveryKeys(keys => ({
                ...keys, [entry.customer + entry.reference]: event.target.value,
              }))}
            /></label>
            <button type="button" disabled={busy || confirm} onClick={() => void send({
              action: "recover", environment: history.environment, customer: entry.customer, reference: entry.reference,
              accessKey: recoveryKeys[entry.customer + entry.reference],
            })}>Consultar emissão pendente</button>
          </>}
        </div>)}
      </div>}
    </section>
  );
}
