"use client";

import { companyUrl } from "@/lib/company-url";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { businessDate, descriptionFor, previousMonth, type BillingCustomer, type IssuerSettings } from "@/lib/nfse-profile";
import styles from "./CustomerArea.module.css";
import FiscalCertificate from "./FiscalCertificate";
import FiscalIssuer from "./FiscalIssuer";
import FiscalApi from "./FiscalApi";
import { hasPermission, permissionGroups, type Permission } from "@/lib/portal-permissions";

type Entry = { _id: string; requestId?: string; competence?: string; customer: string; reference: string; state: "issued" | "rejected" | "pending"; accessKey?: string; error?: string;
  cancellation?: { code: string; registeredAt: string } };
type History = { environment: "test" | "production" | null; records: Entry[]; customers: BillingCustomer[]; hasMore?: boolean; issuer?: IssuerSettings; issuerCnpj?: string; issuerReady?: boolean; certificateValid?: boolean };
type Menu = "companies" | "issue" | "lookup" | "history" | "cancel" | "certificate" | "issuer" | "api" | "users" | "profiles" | "faq" | "support" | "documents" | "accessCompanies" | "email";
type MenuGroup = { label: string; items: { id: Menu; label: string }[] };

async function loadHistory(companyId: string | undefined, query = ""): Promise<History> {
  const response = await fetch(companyUrl("/api/nfse" + query, companyId), { cache: "no-store" });
  if (!response.ok) throw new Error("Não foi possível carregar as emissões.");
  return response.json();
}

function cancellationLabel(event: NonNullable<Entry["cancellation"]>) {
  const label = event.code === "105102" ? "Cancelada por substituição" : "Cancelada";
  const date = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
  return `${label} · ${date.format(new Date(event.registeredAt))} (Brasília)`;
}

export default function ServiceInvoices({ fiscal, permissions, administration, documents, company: tenant, ncl, apiEnabled }: {
  fiscal: boolean;
  ncl: boolean;
  apiEnabled: boolean;
  company?: { _id: string; name: string; cnpjs: string[] };
  permissions: Permission[];
  administration?: { users: ReactNode; profiles: ReactNode; companies: ReactNode; email?: ReactNode };
  documents?: ReactNode;
}) {
  const client = !ncl;
  const companyId = tenant?._id;
  const groups: MenuGroup[] = permissionGroups.map(group => ({
    label: group.label, items: group.items.filter(item => {
      if (!hasPermission(permissions, item.key)) return false;
      if (item.key === "users" || item.key === "profiles") return !!administration;
      if (item.key === "accessCompanies") return !!administration || !!tenant;
      if (item.key === "api" && !apiEnabled) return false;
      if (item.key === "documents") return !!documents;
      if (item.key === "faq" || item.key === "support") return true;
      if (item.key === "issuer" && !client) return false;
      return fiscal;
    }).map(item => ({ id: item.key, label: item.label })),
  })).filter(group => group.items.length > 0);
  if (administration?.email) groups.push({ label: "Administração", items: [{ id: "email", label: "Serviço de e-mail" }] });
  const selectable = groups.flatMap(group => group.items);
  const available = selectable.map(item => item.id);
  const [selectedMenu, setMenu] = useState<Menu | undefined>(() => available.includes("issue") ? "issue" : available[0]);
  const menu = selectedMenu && available.includes(selectedMenu) ? selectedMenu : available[0];
  const needsFiscalData = available.some(item => ["companies", "issuer", "issue", "lookup", "history", "cancel"].includes(item));
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const sectionTitle = useRef<HTMLHeadingElement>(null);
  const moveFocus = useRef(false);
  useEffect(() => {
    if (!moveFocus.current) return;
    sectionTitle.current?.focus();
    moveFocus.current = false;
  }, [menu]);
  const [companyCnpj, setCompanyCnpj] = useState("");
  const [companySearch, setCompanySearch] = useState("");
  const [archiveConfirm, setArchiveConfirm] = useState(false);
  const [observations, setObservations] = useState("");
  const [lookupKey, setLookupKey] = useState("");
  const [lookupResult, setLookupResult] = useState<Entry[]>();
  const [page, setPage] = useState(0);
  const [customer, setCustomer] = useState("");
  const [reference, setReference] = useState(() => previousMonth(businessDate()));
  const [competence, setCompetence] = useState(() => businessDate());
  const [requestId, setRequestId] = useState("");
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
  const activeCustomers = customers.filter(item => !item.inactive);
  const selected = activeCustomers.find(item => item.cnpj === customer);
  const company = customers.find(item => item.cnpj === companyCnpj);
  const searchedCompanies = customers.filter(item => {
    const query = companySearch.trim().toLocaleLowerCase("pt-BR");
    const cnpj = query.replace(/[.\/-]/g, "");
    return item.name.toLocaleLowerCase("pt-BR").includes(query) || (cnpj !== "" && item.cnpj.includes(cnpj));
  });
  const variable = selected?.hourlyRate != null;
  const grossUp = selected?.grossUp ?? 0;
  const gross = Number(hours) * Number(rate) / (1 - grossUp);

  function selectCustomer(item: BillingCustomer) {
    setCustomer(item.cnpj);
    setAmount(item.fixedAmount?.toFixed(2) ?? "");
    setRate(item.hourlyRate?.toString() ?? "");
    setDescription(descriptionFor(item, reference, due));
    setObservations(item.observations ?? "");
    setDescriptionMessage("");
  }
  const locked = history?.records.some(entry => entry.state !== "rejected" &&
    (client ? entry.requestId === requestId : entry.customer === customer && entry.reference === reference));

  function updateTemplate(nextReference: string, nextDue: string) {
    if (selected && nextReference && description === descriptionFor(selected, reference, due)) {
      setDescription(descriptionFor(selected, nextReference, nextDue));
    }
    setReference(nextReference);
    setDue(nextDue);
  }

  useEffect(() => {
    if (!needsFiscalData) return;
    let active = true;
    void loadHistory(companyId).then(data => {
      if (!active) return;
      setHistory(data);
      const item = data.customers.find(customer => !customer.inactive);
      if (!item) return;
      const initialReference = previousMonth(businessDate());
      setCustomer(item.cnpj);
      setReference(initialReference);
      setAmount(item.fixedAmount?.toFixed(2) ?? "");
      setRate(item.hourlyRate?.toString() ?? "");
      setDescription(descriptionFor(item, initialReference, ""));
      setObservations(item.observations ?? "");
    }).catch((error: Error) => {
      if (active) setMessage(error.message);
    });
    return () => { active = false; };
  }, [needsFiscalData, companyId]);

  async function send(body: { action: string; accessKey?: string; [field: string]: unknown }) {
    setBusy(true);
    setConfirm(false);
    setMessage("");
    try {
      const response = await fetch(companyUrl("/api/nfse", companyId), {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const result = await response.json();
      if (response.ok && body.action === "issue") setRequestId("");
      setMessage(response.ok ? (result.message ?? `NFS-e autorizada. Chave: ${result.accessKey}`) : result.error);
      setHistory(await loadHistory(companyId, "?page=" + page));
      if (response.ok && body.action === "syncCancellation" && body.accessKey && (menu === "lookup" || menu === "cancel")) {
        const refreshed = await loadHistory(companyId, "?key=" + encodeURIComponent(body.accessKey));
        setLookupResult(refreshed.records);
      }
    } catch {
      setMessage(body.action === "syncCancellation" ? "Não foi possível atualizar a consulta no histórico." :
        "Falha de comunicação. Atualize o histórico antes de transmitir novamente.");
    } finally {
      setBusy(false);
    }
  }

  async function saveCompany(body: Record<string, unknown>) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(companyUrl("/api/nfse", companyId), {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        setMessage(result?.error ?? "Não foi possível salvar o cadastro fiscal.");
        return;
      }
      setArchiveConfirm(false);
      if (body.action === "create") setCompanyCnpj(String(body.cnpj));
      setHistory(await loadHistory(companyId, "?page=" + page));
      setMessage(body.action === "archive" ? "Empresa excluída da emissão. O histórico foi preservado." : "Cadastro fiscal salvo.");
    } catch {
      setMessage("Não foi possível confirmar o cadastro. Atualize a página para conferir.");
    } finally {
      setBusy(false);
    }
  }

  async function consult() {
    setBusy(true);
    setMessage("");
    setLookupResult(undefined);
    try {
      const data = await loadHistory(companyId, "?key=" + encodeURIComponent(lookupKey.trim().toUpperCase()));
      setLookupResult(data.records);
    } catch {
      setMessage("Não foi possível consultar a chave.");
    } finally {
      setBusy(false);
    }
  }

  async function changePage(next: number) {
    setBusy(true);
    setMessage("");
    try {
      setHistory(await loadHistory(companyId, "?page=" + next));
      setPage(next);
    } catch {
      setMessage("Não foi possível carregar o histórico.");
    } finally {
      setBusy(false);
    }
  }

  const currentLabel = selectable.find(item => item.id === menu)?.label;
  const showsEnvironment = menu === "issue" || menu === "lookup" || menu === "history" || menu === "cancel";

  function openSection(next: Menu) {
    if (next !== menu) moveFocus.current = true;
    else sectionTitle.current?.focus();
    setMenu(next);
    setMenuOpen(false);
    setConfirm(false);
    setArchiveConfirm(false);
    setMessage("");
    setLookupResult(undefined);
    if (next === "issue" && !selected && activeCustomers[0]) selectCustomer(activeCustomers[0]);
  }

  function cancellationAction(entry: Entry) {
    if (!entry.accessKey || entry.state !== "issued") return null;
    if (entry.cancellation) return <a href={companyUrl(`/api/nfse?format=cancellation&key=${entry.accessKey}`, companyId)}>Baixar XML do cancelamento</a>;
    if (!available.includes("cancel")) return null;
    return <button type="button" disabled={busy || !history?.environment || !history.certificateValid} onClick={() => void send({
      action: "syncCancellation", environment: history?.environment, accessKey: entry.accessKey,
    })}>Consultar cancelamento na SEFIN</button>;
  }

  if (!menu) return <p>Seu perfil ainda não tem opções de acesso habilitadas.</p>;
  return (
    <section className={styles.stack}>
      <div className={styles.menuHeader} onKeyDown={event => {
        if (event.key === "Escape" && menuOpen) {
          setMenuOpen(false);
          menuButton.current?.focus();
        }
      }}>
        <div className={styles.rows}>
          <button type="button" ref={menuButton} className={styles.menuToggle} aria-expanded={menuOpen}
            aria-controls="client-menu" onClick={() => setMenuOpen(open => !open)}>
            <span aria-hidden="true">☰</span> Menu
          </button>
          <h2 ref={sectionTitle} tabIndex={-1}>{currentLabel}</h2>
        </div>
        <nav id="client-menu" className={styles.clientMenu} aria-label="Menu da Área do Cliente" hidden={!menuOpen}>
          {menuOpen && groups.map(group => <details key={group.label} open={group.items.some(item => item.id === menu)}>
            <summary>{group.label}</summary>
            <ul>
              {group.items.map(item => <li key={item.id}>
                <button type="button" aria-current={menu === item.id ? "page" : undefined} disabled={busy}
                  onClick={() => openSection(item.id)}>{item.label}</button>
              </li>)}
            </ul>
          </details>)}
        </nav>
      </div>
      {menu === "users" && administration?.users}
      {menu === "profiles" && administration?.profiles}
      {menu === "email" && administration?.email}
      {menu === "documents" && documents}
      {menu === "faq" && <section className={styles.panel}>
        {fiscal && <>
          <details><summary>O que preciso para emitir NFS-e?</summary>
            <p>Confira os dados do emissor, cadastre o tomador e mantenha um certificado válido. Revise os dados da nota antes de confirmar a transmissão.</p>
          </details>
          <details><summary>Onde baixo o XML e o PDF?</summary>
            <p>Abra Consulta NFS-e ou Histórico de Emissões e localize a nota autorizada.</p>
          </details>
          <details><summary>Como registro um cancelamento?</summary>
            <p>Solicite o cancelamento no Portal Nacional e use a consulta de cancelamento para atualizar o histórico.</p>
          </details>
        </>}
        <details><summary>Como habilito o acesso fiscal?</summary>
          <p>A administração precisa vincular sua conta à empresa e atribuir as permissões fiscais.</p>
        </details>
      </section>}
      {menu === "support" && <section className={styles.panel}>
        <p>Fale com a NCL IT por e-mail.</p>
        <a href="mailto:ncl_it@nclit.com.br">ncl_it@nclit.com.br</a>
      </section>}
      {menu === "certificate" && <FiscalCertificate companyId={companyId} onUpload={() => setHistory(current => current ? { ...current, certificateValid: true } : current)} />}
      {menu === "api" && <FiscalApi admin={ncl} companyId={companyId} />}
      {menu === "issuer" && history && <FiscalIssuer companyId={companyId} issuer={history.issuer} cnpj={history.issuerCnpj} onSave={issuer =>
        setHistory(current => current ? { ...current, issuer, issuerReady: true } : current)} />}
      {showsEnvironment && history && <p>{history.environment === "production" ? "Produção · emissão fiscal" :
        history.environment === "test" ? "Ambiente de testes · sem valor fiscal" :
        "Transmissão indisponível até a configuração do certificado digital e do ambiente."}</p>}
      {history && !history.certificateValid && (menu === "issue" || menu === "cancel" || menu === "lookup") &&
        <p role="status">Sua empresa não está com um certificado válido habilitado para emissão ou consultas que exigem certificado digital.</p>}
      {menu === "issue" && (selected ? <form className={styles.form} onSubmit={event => { event.preventDefault(); if (client && !requestId) setRequestId(crypto.randomUUID()); setConfirm(true); }}>
        <fieldset className={styles.stack} disabled={busy || confirm}>
          <label>Tomador por CNPJ <select value={customer} onChange={event => {
            const item = activeCustomers.find(entry => entry.cnpj === event.target.value);
            if (item) selectCustomer(item);
          }}>
            {activeCustomers.map(item => <option key={item.cnpj} value={item.cnpj}>{item.name} · {item.cnpj}</option>)}
          </select></label>
          <p>{selected.schedule} · {selected.phone} · {selected.email}</p>
          {selected.address && <p>{selected.address.street}, {selected.address.number} · {selected.address.district} · CEP {selected.address.postalCode}</p>}
          {client ? <label>Data de competência<input type="date" required max={businessDate()} value={competence}
            onChange={event => setCompetence(event.target.value)} /></label> : <>
          <label>Mês de referência do serviço <input type="month" required value={reference}
            max={businessDate().slice(0, 7)} onChange={event => updateTemplate(event.target.value, due)} /></label>
          <p>Competência fiscal igual à data da emissão em Brasília.</p></>}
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
          {!client && <button type="button" disabled={!reference} onClick={() => {
            const template = descriptionFor(selected, reference, due);
            setDescriptionMessage(description === template ? "A descrição padrão já está aplicada." : "Descrição padrão aplicada.");
            setDescription(template);
          }}>
            Aplicar descrição do cliente
          </button>}
          <label>Informações complementares da NFS-e <textarea rows={4} maxLength={2000} value={observations}
            onChange={event => setObservations(event.target.value)} /></label>
          {descriptionMessage && <p role="status">{descriptionMessage}</p>}
          <button type="submit">Revisar transmissão</button>
        </fieldset>
        {confirm && <div className={styles.stack}>
          <p>{selected.name} · {client ? competence : reference} · {Number(amount).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</p>
          <p style={{ whiteSpace: "pre-wrap" }}>{description}</p>
          {observations && <p><strong>Informações complementares</strong> · {observations}</p>}
          {!history?.environment && <p>Configure o certificado e o ambiente para transmitir.</p>}
          {client && !history?.issuerReady && <p>Preencha os dados do emissor antes de transmitir.</p>}
          {locked && <p>Já existe uma emissão autorizada ou pendente. Confira o histórico.</p>}
          <button type="button" disabled={busy || !history?.environment || !history.certificateValid || locked || (client && !history.issuerReady)} onClick={() => void send({
            action: "issue", environment: history?.environment, customer, reference: client ? competence.slice(0, 7) : reference,
            ...(client ? { requestId, competence } : {}), amount: Math.round(Number(amount) * 100), description, observations,
          })}>Confirmar transmissão</button>
          <button type="button" onClick={() => setConfirm(false)}>Voltar para edição</button>
        </div>}
      </form> : history && <p>Cadastre uma empresa ativa para emitir NFS-e.</p>)}
      {menu === "accessCompanies" && (administration?.companies ?? (tenant && <section className={styles.panel}>
        <h3>{tenant.name}</h3>
        <p>CNPJs vinculados: {tenant.cnpjs.join(", ")}</p>
        {available.includes("certificate") && <FiscalCertificate companyId={companyId} onUpload={() => setHistory(current => current ? { ...current, certificateValid: true } : current)} />}
      </section>))}
      {menu === "companies" && <section className={styles.panel}>
        <h3>Tomadores das NFS-e</h3>
        <div className={styles.form}>
          <label>Buscar por nome ou CNPJ <input type="search" value={companySearch}
            onChange={event => setCompanySearch(event.target.value)} /></label>
          <label>Empresa <select value={companyCnpj} onChange={event => {
            setCompanyCnpj(event.target.value);
            setArchiveConfirm(false);
          }}>
            <option value="">Incluir empresa</option>
            {company && !searchedCompanies.includes(company) && <option value={company.cnpj}>{company.name} · {company.cnpj}</option>}
            {searchedCompanies.map(item => <option key={item.cnpj} value={item.cnpj}>
              {item.name} · {item.cnpj}{item.inactive ? " · Excluída da emissão" : ""}
            </option>)}
          </select></label>
          <a href="https://www.gov.br/pt-br/servicos/consultar-cadastro-nacional-de-pessoas-juridicas" target="_blank" rel="noreferrer">
            Consultar CNPJ na Receita Federal
          </a>
        </div>
        <form key={companyCnpj} className={styles.form} onSubmit={event => {
          event.preventDefault();
          const fields = Object.fromEntries(new FormData(event.currentTarget));
          const cnpj = company?.cnpj ?? String(fields.cnpj).replace(/[.\/\s-]/g, "");
          void saveCompany({ ...fields, cnpj, action: company ? "update" : "create" });
        }}>
          <fieldset className={styles.stack} disabled={busy || archiveConfirm}>
            <label>CNPJ <input name="cnpj" inputMode="numeric" required readOnly={!!company}
              defaultValue={company?.cnpj} maxLength={18} /></label>
            <label>Razão social <input name="name" required maxLength={150} defaultValue={company?.name} /></label>
            <label>Telefone <input name="phone" type="tel" required defaultValue={company?.phone} /></label>
            <label>E-mail <input name="email" type="email" required maxLength={80} defaultValue={company?.email} /></label>
            <label>Código IBGE do município <input name="municipalityCode" inputMode="numeric"
              pattern="[0-9]{7}" required defaultValue={company?.address?.municipalityCode} /></label>
            <label>CEP <input name="postalCode" inputMode="numeric" pattern="[0-9]{5}-?[0-9]{3}"
              required defaultValue={company?.address?.postalCode} /></label>
            <label>Logradouro <input name="street" required maxLength={255} defaultValue={company?.address?.street} /></label>
            <label>Número <input name="number" required maxLength={60} defaultValue={company?.address?.number} /></label>
            <label>Complemento <input name="complement" maxLength={156} defaultValue={company?.address?.complement} /></label>
            <label>Bairro <input name="district" required maxLength={60} defaultValue={company?.address?.district} /></label>
            <label>Observação padrão para a NFS-e <textarea rows={4} name="observations" maxLength={2000} defaultValue={company?.observations} /></label>
            <button type="submit">{company?.inactive ? "Salvar e reativar" : "Salvar empresa"}</button>
          </fieldset>
        </form>
        {company && !company.inactive && (archiveConfirm ? <div className={styles.stack}>
          <p>Excluir {company.name} da lista de emissão? As notas permanecem no histórico.</p>
          <div className={styles.rows}>
            <button type="button" disabled={busy} onClick={() => void saveCompany({ action: "archive", cnpj: company.cnpj })}>Confirmar exclusão</button>
            <button type="button" disabled={busy} onClick={() => setArchiveConfirm(false)}>Voltar</button>
          </div>
        </div> : <button type="button" disabled={busy} onClick={() => setArchiveConfirm(true)}>Excluir da emissão</button>)}
      </section>}
      {(menu === "lookup" || menu === "cancel") && <section className={styles.panel}>
        <h3>{menu === "lookup" ? "Consultar NFS-e" : "Cancelamento de NFS-e"}</h3>
        <form className={styles.form} onSubmit={event => { event.preventDefault(); void consult(); }}>
          <label>Chave de acesso <input value={lookupKey} required maxLength={50} pattern="[A-Za-z0-9]{50}"
            onChange={event => { setLookupKey(event.target.value); setLookupResult(undefined); }} /></label>
          <button disabled={busy}>Buscar no histórico</button>
        </form>
        {lookupResult?.length === 0 && <p>Chave não encontrada nas emissões deste ambiente.</p>}
        {lookupResult?.map(entry => <div key={entry.accessKey} className={styles.stack}>
          <p>{customers.find(item => item.cnpj === entry.customer)?.name ?? entry.customer} · {entry.reference} · {entry.cancellation ? cancellationLabel(entry.cancellation) : entry.state === "issued" ? "Autorizada no histórico" : entry.state}</p>
          {entry.accessKey && menu === "lookup" && <div className={styles.rows}>
            <a href={companyUrl(`/api/nfse?format=xml&key=${entry.accessKey}`, companyId)}>Baixar XML</a>
            <a href={companyUrl(`/api/nfse?format=pdf&key=${entry.accessKey}`, companyId)}>Baixar DANFSe em PDF</a>
          </div>}
          {menu === "cancel" && entry.accessKey && <p><strong>Chave da nota</strong> · {entry.accessKey}</p>}
          {cancellationAction(entry)}
        </div>)}
        {menu === "lookup" && history?.environment !== "test" && <p>
          <a href="https://www.nfse.gov.br/ConsultaPublica/" target="_blank" rel="noreferrer">Consultar situação no Portal Nacional</a>
        </p>}
        {menu === "cancel" && history?.environment !== "test" && <p>
          O cancelamento fiscal é feito no Portal Nacional. Acesse as notas emitidas, localize a chave e revise a solicitação antes de confirmar.
          {" "}<a href="https://www.nfse.gov.br/EmissorNacional" target="_blank" rel="noreferrer">Abrir Emissor Nacional</a>
        </p>}
        {menu === "cancel" && history?.environment === "test" && <p>
          <a href="https://www.producaorestrita.nfse.gov.br/EmissorNacional" target="_blank" rel="noreferrer">Abrir Emissor Nacional de testes</a>
        </p>}
      </section>}
      {message && (showsEnvironment || menu === "companies") && <p role="status">{message}</p>}
      {menu === "history" && history && <div className={styles.stack}>
        <h3>Histórico de emissões</h3>
        {history.records.map(entry => <div className={styles.rows} key={entry._id}>
          <span>{customers.find(item => item.cnpj === entry.customer)?.name ?? entry.customer} · {entry.reference}</span>
          {entry.state === "issued" && entry.accessKey && <>
            <span>{entry.cancellation ? cancellationLabel(entry.cancellation) : "Autorizada no histórico"}</span>
            <a href={companyUrl(`/api/nfse?format=xml&key=${entry.accessKey}`, companyId)}>Baixar XML</a>
            <a href={companyUrl(`/api/nfse?format=pdf&key=${entry.accessKey}`, companyId)}>Baixar DANFSe em PDF</a>
            {cancellationAction(entry)}
          </>}
          {entry.state === "rejected" && <span>Rejeitada · {entry.error}</span>}
          {entry.state === "pending" && <>
            <label>Chave de acesso do portal (opcional) <input
              value={recoveryKeys[entry._id] ?? ""}
              maxLength={50}
              disabled={busy || confirm}
              onChange={event => setRecoveryKeys(keys => ({
                ...keys, [entry._id]: event.target.value,
              }))}
            /></label>
            <button type="button" disabled={busy || confirm || !history.certificateValid} onClick={() => void send({
              action: "recover", environment: history.environment, customer: entry.customer, reference: entry.reference,
              requestId: entry.requestId,
              accessKey: recoveryKeys[entry._id],
            })}>Consultar emissão pendente</button>
          </>}
        </div>)}
        <div className={styles.rows}>
          <button type="button" disabled={busy || page === 0} onClick={() => void changePage(page - 1)}>Anterior</button>
          <span>Página {page + 1}</span>
          <button type="button" disabled={busy || !history.hasMore} onClick={() => void changePage(page + 1)}>Próxima</button>
        </div>
      </div>}
    </section>
  );
}
