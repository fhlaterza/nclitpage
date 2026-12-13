"use client";

import { companyUrl } from "@/lib/company-url";
import Link from "next/link";
import { defaultPermissions, hasPermission, permissionGroups, type Permission, type Scope } from "@/lib/portal-permissions";
import type { PortalProfile } from "@/lib/portal-profiles";
import FiscalCertificate from "./FiscalCertificate";
import ServiceInvoices from "./ServiceInvoices";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import styles from "./CustomerArea.module.css";

type Company = { _id: string; name: string; cnpjs: string[]; apiEnabled?: boolean; ncl?: boolean };
type Pending = { _id: string; fullName: string; cpf: string; email: string; requestedCompany: string; status: string; companyId?: string; accessProfileId?: string };
type Session = { permissions: Permission[]; admin: boolean; canManageEmail: boolean; legacyNcl: boolean; companies: Company[]; linked: boolean; name: string };
type Invoice = { issuer: string; key: string };
type InvoiceWithXml = Invoice & { xml: string };

class RequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch("/api/cliente/" + path, { ...options, cache: "no-store" });
  const body = await response.json();
  if (!response.ok) throw new RequestError(body.error || "Não foi possível concluir a solicitação.", response.status);
  return body;
}

function post<T>(path: string, values: object) {
  return api<T>(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values) });
}

function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  async function run(action: () => Promise<{ message?: string } | void>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await action();
      setMessage(result?.message ?? "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível concluir a solicitação.");
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, message, run };
}

function Feedback({ error, message }: { error: string; message: string }) {
  return <>{error && <p role="alert" className={styles.error}>{error}</p>}{message && <p role="status">{message}</p>}</>;
}

export function AccountForm({ mode }: { mode: "registration" | "activation" }) {
  const action = useAction();
  const registration = mode === "registration";
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    void action.run(async () => {
      if (!registration && values.password !== values.confirm) throw new Error("As senhas precisam ser iguais.");
      const result = await post<{ message: string }>(registration ? "cadastro" : "ativacao", values);
      form.reset();
      return result;
    });
  }
  return (
    <section className={styles.panel}>
      <p>{registration
        ? "Solicite acesso à Área do Cliente. Você receberá um e-mail de confirmação e, após a aprovação, uma senha temporária."
        : "Use a senha temporária enviada por e-mail. A nova senha precisa de pelo menos 12 caracteres, com maiúscula, minúscula, número e símbolo."}</p>
      <form onSubmit={submit} className={styles.form}>
        {registration && <>
          <label>Nome completo<input name="fullName" autoComplete="name" maxLength={150} required /></label>
          <label>CPF<input name="cpf" inputMode="numeric" maxLength={14} required /></label>
        </>}
        <label>E-mail<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
        {registration ? (
          <label>Empresa que você representa<input name="company" autoComplete="organization" maxLength={150} required /></label>
        ) : <>
          <label>Senha temporária<input name="temporary" type="password" autoComplete="one-time-code" required /></label>
          <label>Nova senha<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={72} required /></label>
          <label>Confirme a nova senha<input name="confirm" type="password" autoComplete="new-password" minLength={12} maxLength={72} required /></label>
        </>}
        <button disabled={action.busy}>{registration ? "Solicitar cadastro" : "Definir nova senha"}</button>
        <Feedback {...action} />
        <Link href="/login">Ir para o login</Link>
      </form>
    </section>
  );
}

type AdministrationData = {
  companies: Company[];
  pending: Pending[];
  users: (Pick<Pending, "_id" | "fullName" | "email" | "companyId" | "accessProfileId"> & { status?: string; companyIds?: string[]; canLinkCompanies: boolean })[];
  roles: PortalProfile[];
  fiscal: { _id: string; issuerCnpj: string; enabled?: boolean }[];
};

function Administration({ section, onCompaniesChange, activeCompanyId, canManageCertificate }: {
  section: "users" | "profiles" | "companies"; onCompaniesChange?: () => Promise<void>;
  activeCompanyId?: string; canManageCertificate?: boolean;
}) {
  const [data, setData] = useState<AdministrationData>();
  const [selected, setSelected] = useState("");
  const [roleId, setRoleId] = useState("");
  const [userView, setUserView] = useState<"register" | "lookup" | "approval">("register");
  const [selectedUserId, setSelectedUserId] = useState("");
  const [scope, setScope] = useState<Scope>("company");
  const [initialError, setInitialError] = useState("");
  const action = useAction();
  const reload = useCallback(async () => {
    setData(await api<AdministrationData>("administracao?secao=" + section));
  }, [section]);
  useEffect(() => { void reload().catch(err => setInitialError(err.message)); }, [reload]);

  function submit(event: FormEvent<HTMLFormElement>, endpoint: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const values = Object.fromEntries(fields);
    const payload = endpoint === "perfil-usuario" ? { ...values, scope, permissions: fields.getAll("permissions") }
      : endpoint === "vincular-empresas" ? { ...values, companyIds: fields.getAll("companyIds") } : values;
    void action.run(async () => {
      const result = await post<{ message: string }>(endpoint, payload);
      await reload();
      if (endpoint === "empresa" || endpoint === "vincular-empresas") await onCompaniesChange?.();
      if (endpoint === "empresa") { form.reset(); setSelected(""); }
      if (endpoint === "criar-usuario") { form.reset(); setUserView("approval"); }
      return result;
    });
  }

  if (!data) return <p role={initialError ? "alert" : "status"}>{initialError || "Carregando administração..."}</p>;
  const company = data.companies.find(item => item._id === selected);
  const fiscal = data.fiscal.find(item => item._id === "company:" + selected);
  const role = data.roles.find(item => item._id === roleId);
  const selectedUser = data.users.find(user => user._id === selectedUserId);
  return (
    <div className={styles.stack}>
      <Feedback {...action} />
      {section === "profiles" && <>
        <section className={styles.panel}>
          <h2>Permissões por perfil</h2>
          <label>Perfil <select value={roleId} onChange={event => {
            const next = event.target.value;
            setRoleId(next);
            setScope(data.roles.find(item => item._id === next)?.scope ?? "company");
          }}>
            <option value="">Criar perfil</option>
            {data.roles.map(item => <option key={item._id} value={item._id}>{item.name}</option>)}
          </select></label>
          <form key={roleId} className={styles.form} onSubmit={event => submit(event, "perfil-usuario")}>
            <input type="hidden" name="id" value={roleId} />
            <label>Nome do perfil<input name="name" maxLength={80} required defaultValue={role?.name} /></label>
            <label>Escopo de acesso<select value={scope} disabled={!!role} onChange={event => setScope(event.target.value as Scope)}>
              <option value="company">Empresa vinculada</option>
              <option value="ncl">Administração da NCL</option>
            </select></label>
            <p>Marque o grupo e as opções que o perfil poderá usar. O nome do perfil é livre. O escopo define de quem são os dados e o certificado.</p>
            {permissionGroups.map(group => <fieldset className={styles.permissionFields} key={group.key}>
              <legend>{group.label}</legend>
              <label><input type="checkbox" name="permissions" value={group.key}
                defaultChecked={role?.permissions.includes(group.key)} /> Exibir grupo</label>
              {group.items.map(item => <label key={item.key}>
                <input type="checkbox" name="permissions" value={item.key}
                  disabled={!defaultPermissions(scope).includes(item.key)} defaultChecked={role?.permissions.includes(item.key)} /> {item.label}
              </label>)}
            </fieldset>)}
            <button disabled={action.busy}>Salvar perfil</button>
          </form>
        </section>
        <section className={styles.panel}>
          <h2>Atribuir perfil a usuário</h2>
          <form className={styles.form} onSubmit={event => submit(event, "atribuir-perfil")}>
            <label>Usuário<select name="userId" required defaultValue="">
              <option value="">Selecione um usuário</option>
              {data.users.map(user => <option key={user._id} value={user._id}>
                {user.email} · {data.roles.find(item => item._id === user.accessProfileId)?.name ?? "Cliente padrão"}
              </option>)}
            </select></label>
            <label>Novo perfil<select name="profileId" defaultValue="">
              <option value="">Cliente padrão</option>
              {data.roles.map(item => <option key={item._id} value={item._id}>{item.name} · {item.scope === "ncl" ? "NCL" : "empresa"}</option>)}
            </select></label>
            <button disabled={action.busy || !data.users.length}>Atribuir perfil</button>
          </form>
        </section>
      </>}
      {section !== "users" && <section className={styles.panel}>
        <h2>{section === "companies" ? "Empresas com acesso à Área do Cliente" : "Perfis de acesso"}</h2>
        {section === "profiles" && <>
          <dl>
            <dt><strong>Administrador</strong></dt>
            <dd>Gerencia os acessos e as emissões da NCL.</dd>
            <dt><strong>Cliente</strong></dt>
            <dd>Acessa os dados da empresa vinculada. O perfil define quais funções ficam disponíveis em cada empresa vinculada.</dd>
          </dl>
          <label>Empresa <select value={selected} onChange={event => setSelected(event.target.value)}>
            <option value="">Selecione a empresa</option>
            {data.companies.map(item => <option key={item._id} value={item._id}>{item.name}</option>)}
          </select></label>
        </>}
        {section === "companies" && <form className={styles.form} onSubmit={event => submit(event, "empresa")}>
          <label>Empresa<select name="id" value={selected} onChange={event => setSelected(event.target.value)}>
            <option value="">Cadastrar nova empresa</option>
            {data.companies.map(item => <option key={item._id} value={item._id}>{item.name}</option>)}
          </select></label>
          <label>Nome da empresa<input key={selected} name="name" defaultValue={company?.name} maxLength={150} required /></label>
          {company && <p>CNPJs vinculados: {company.cnpjs.join(", ")}</p>}
          <label>{company ? "CNPJs a adicionar" : "CNPJs"}<textarea name="cnpjs" placeholder="Um CNPJ completo por linha" required={!company} /></label>
          <label key={"api-" + selected}><input type="checkbox" name="apiEnabled" defaultChecked={company ? company.apiEnabled !== false : false} />
            Habilitar API e Swagger para esta empresa
          </label>
          <button disabled={action.busy}>Salvar empresa</button>
        </form>}
        {section === "companies" && company && canManageCertificate && (company._id === activeCompanyId
          ? <FiscalCertificate companyId={activeCompanyId} />
          : <p>Para gerenciar o certificado dessa empresa, vincule sua conta a ela e selecione-a em Empresa em uso.</p>)}
        {section === "profiles" && company && <form key={company._id} className={styles.form} onSubmit={event => submit(event, "perfil-fiscal")}>
          <h3>Perfil fiscal da empresa</h3>
          <input type="hidden" name="companyId" value={company._id} />
          <label>CNPJ emissor<select name="issuerCnpj" defaultValue={fiscal?.issuerCnpj}>
            {company.cnpjs.filter(cnpj => !fiscal || cnpj === fiscal.issuerCnpj).map(cnpj =>
              <option key={cnpj} value={cnpj}>{cnpj}</option>)}
          </select></label>
          <button disabled={action.busy}>Salvar perfil fiscal</button>
        </form>}
      </section>}
      {section === "users" && <>
      <nav aria-label="Gestão de usuários">
        <button type="button" aria-pressed={userView === "register"} onClick={() => setUserView("register")}>Cadastro</button>{" "}
        <button type="button" aria-pressed={userView === "lookup"} onClick={() => setUserView("lookup")}>Consulta</button>{" "}
        <button type="button" aria-pressed={userView === "approval"} onClick={() => setUserView("approval")}>Validação e ativação</button>
      </nav>
      {userView === "register" && <section className={styles.panel}>
        <h2>Cadastrar usuário</h2>
        <form className={styles.form} onSubmit={event => submit(event, "criar-usuario")}>
          <label>Nome completo<input name="fullName" required maxLength={150} /></label>
          <label>CPF<input name="cpf" required inputMode="numeric" maxLength={14} /></label>
          <label>E-mail<input name="email" type="email" required maxLength={254} /></label>
          <label>Empresa informada<input name="company" required maxLength={150} /></label>
          <button disabled={action.busy}>Cadastrar para aprovação</button>
        </form>
      </section>}
      {userView === "lookup" && <section className={styles.panel}>
        <h2>Consultar usuário</h2>
        {data.users.length ? <label>Usuário<select value={selectedUserId} onChange={event => setSelectedUserId(event.target.value)}>
          <option value="">Selecione um usuário</option>
          {data.users.map(user => <option key={user._id} value={user._id}>{user.email}</option>)}
        </select></label> : <p>Nenhum usuário cadastrado.</p>}
        {selectedUser && <p>Status: {selectedUser.status === "active" ? "Ativo" : selectedUser.status === "invited" ? "Aguardando ativação" : selectedUser.status === "pending" ? "Aguardando aprovação" : "Cadastro anterior ao fluxo de convites"}</p>}
        {selectedUser?.canLinkCompanies && <form key={selectedUser._id} className={styles.form}
          onSubmit={event => submit(event, "vincular-empresas")}>
          <h3>{selectedUser.fullName || selectedUser.email}</h3>
          <input type="hidden" name="userId" value={selectedUser._id} />
          <label>Empresas vinculadas<select name="companyIds" multiple key={(selectedUser.companyIds ?? [selectedUser.companyId]).join(",")}
            defaultValue={selectedUser.companyIds ?? (selectedUser.companyId ? [selectedUser.companyId] : [])}>
            {data.companies.map(company => <option key={company._id} value={company._id}>{company.name}</option>)}
          </select></label>
          <button disabled={action.busy}>Salvar vínculos</button>
        </form>}
      </section>}
      {userView === "approval" && <section className={styles.panel}>
        <h2>Usuários aguardando validação ou ativação</h2>
        {data.pending.length === 0 && <p>Nenhuma solicitação pendente.</p>}
        <div className={styles.stack}>
          {data.pending.map(user => <article key={user._id}>
            <h3>{user.fullName}</h3>
            <p>{user.email} · CPF {user.cpf} · Empresa informada: {user.requestedCompany}</p>
            <form className={styles.form} onSubmit={event => submit(event, "aprovar")}>
              <input type="hidden" name="userId" value={user._id} />
              <label>Empresa autorizada<select name="companyId" defaultValue={user.companyId ?? ""} required>
                <option value="">Selecione a empresa</option>
                {data.companies.map(item => <option key={item._id} value={item._id}>{item.name}</option>)}
              </select></label>
              {data.roles.length > 0 && <label>Perfil de acesso<select name="profileId" defaultValue={user.accessProfileId ?? ""}>
                <option value="">Cliente padrão</option>
                {data.roles.map(item => <option key={item._id} value={item._id}>{item.name} · {item.scope === "ncl" ? "NCL" : "empresa"}</option>)}
              </select></label>}
              <button disabled={action.busy || data.companies.length === 0}>{user.status === "invited" ? "Reenviar nova senha temporária" : "Aprovar e enviar senha temporária"}</button>
            </form>
          </article>)}
        </div>
      </section>}</>}
    </div>
  );
}

function InvoiceDetails({ invoice }: { invoice: InvoiceWithXml }) {
  const xml = new DOMParser().parseFromString(invoice.xml, "application/xml");
  const value = (element: Document | Element, selector: string) => element.querySelector(selector)?.textContent ?? "";
  const items = [...xml.querySelectorAll("infNFe > det > prod")];
  function download() {
    const url = URL.createObjectURL(new Blob([invoice.xml], { type: "application/xml" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = invoice.key + ".xml";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <article>
      <h3>Nota {value(xml, "ide > nNF")} · Série {value(xml, "ide > serie")}</h3>
      <p>{invoice.key}</p>
      <p>Emitente: {value(xml, "emit > xNome")} · {invoice.issuer}</p>
      <p>Destinatário: {value(xml, "dest > xNome") || "Não informado"}</p>
      <p>Total da nota: {formatMoney(value(xml, "ICMSTot > vNF"))}</p>
      {items.length > 0 && <div className={styles.table}><table>
        <thead><tr><th scope="col">Produto</th><th scope="col">Quantidade</th><th scope="col">Valor</th></tr></thead>
        <tbody>{items.map((item, index) => <tr key={index}>
          <td>{value(item, "xProd")}</td><td>{value(item, "qCom")}</td><td>{formatMoney(value(item, "vProd"))}</td>
        </tr>)}</tbody>
      </table></div>}
      <p><button type="button" onClick={download}>Baixar XML</button></p>
    </article>
  );
}

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
function formatMoney(value: string) {
  return value && Number.isFinite(Number(value)) ? brl.format(Number(value)) : "—";
}

function Invoices({ companyId }: { companyId: string }) {
  const [invoice, setInvoice] = useState<InvoiceWithXml>();
  const [list, setList] = useState<{ invoices: Invoice[]; more: boolean }>();
  const [page, setPage] = useState(1);
  const [listError, setListError] = useState("");
  const action = useAction();
  const reload = useCallback(async () => {
    setList(await api<{ invoices: Invoice[]; more: boolean }>(companyUrl("xml?pagina=" + page, companyId)));
    setListError("");
  }, [page, companyId]);
  useEffect(() => { void reload().catch(err => setListError(err.message)); }, [reload]);

  function lookup(key: string) {
    setInvoice(undefined);
    void action.run(async () => {
      const result = await api<{ invoice: InvoiceWithXml }>(companyUrl("xml?chave=" + encodeURIComponent(key), companyId));
      setInvoice(result.invoice);
    });
  }

  function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get("xml");
    if (!(file instanceof File)) return;
    void action.run(async () => {
      const result = await api<{ message: string }>(companyUrl("xml", companyId), { method: "POST", headers: { "Content-Type": "application/xml" }, body: file });
      form.reset();
      if (page === 1) await reload();
      else setPage(1);
      return result;
    });
  }

  return (
    <div className={styles.stack}>
      <section className={styles.panel}>
        <h2>Notas fiscais eletrônicas</h2>
        <form className={styles.form} onSubmit={upload}>
          <label>Arquivo XML da nota<input name="xml" type="file" accept=".xml,application/xml,text/xml" required /></label>
          <button disabled={action.busy}>Importar XML</button>
        </form>
        <hr />
        <form className={styles.form} onSubmit={event => {
          event.preventDefault();
          lookup(String(new FormData(event.currentTarget).get("key") ?? ""));
        }}>
          <label>Chave de acesso<input name="key" inputMode="numeric" autoComplete="off" maxLength={60} required /></label>
          <p>Digite, cole ou bipe o código de barras do DANFE.</p>
          <button disabled={action.busy}>Consultar nota</button>
        </form>
        <Feedback {...action} />
        {invoice && <InvoiceDetails invoice={invoice} />}
      </section>
      <section className={styles.panel}>
        <h2>XMLs da empresa</h2>
        {listError ? <p role="alert">{listError}</p> : list ? <>
          {list.invoices.length === 0 ? <p>Nenhum XML importado.</p> :
            <ul className={styles.list}>{list.invoices.map(item => <li key={item.key}>
              <button type="button" disabled={action.busy} onClick={() => lookup(item.key)}>{item.key}</button>
            </li>)}</ul>}
          <div className={styles.rows}>
            {page > 1 && <button type="button" onClick={() => setPage(page - 1)}>Anterior</button>}
            {list.more && <button type="button" onClick={() => setPage(page + 1)}>Próxima</button>}
          </div>
        </> : <p role="status">Carregando notas...</p>}
      </section>
    </div>
  );
}

type EmailSettings = { provider: "resend" | "zoho"; from: string; hasKey: boolean; editable: boolean };

function EmailAdministration() {
  const [settings, setSettings] = useState<EmailSettings>();
  const [error, setError] = useState("");
  const action = useAction();
  useEffect(() => {
    void api<EmailSettings>("servico-email").then(setSettings).catch(err => setError(err.message));
  }, []);

  if (!settings) return <p role={error ? "alert" : "status"}>{error || "Carregando configuração de e-mail..."}</p>;
  if (settings.provider === "zoho") return <section className={styles.panel}>
    <p>Envio pelo Zoho Mail{settings.from && ` · ${settings.from}`}</p>
    {!settings.hasKey && <p role="alert">Complete a configuração do Zoho Mail nas variáveis do servidor.</p>}
    <button type="button" disabled={action.busy || !settings.hasKey}
      onClick={() => void action.run(() => post<{ message: string }>("teste-email", {}))}>Enviar teste para meu e-mail</button>
    <Feedback {...action} />
  </section>;
  return <section className={styles.panel}>
    <p>Esta configuração vale para os convites e avisos de cadastro da Área do Cliente. Use um remetente autorizado no Resend.</p>
    {!settings.editable && <p role="alert">A edição exige uma conta principal e uma chave de proteção no servidor.</p>}
    <form className={styles.form} onSubmit={event => {
      event.preventDefault();
      const form = event.currentTarget;
      const values = Object.fromEntries(new FormData(form));
      void action.run(async () => {
        const result = await post<{ message: string }>("servico-email", values);
        form.reset();
        setSettings(await api<EmailSettings>("servico-email"));
        return result;
      });
    }}>
      <label>Serviço<select name="provider" defaultValue={settings.provider} disabled={!settings.editable}><option value="resend">Resend</option></select></label>
      <label>Remetente<input key={settings.from} name="from" defaultValue={settings.from} disabled={!settings.editable} required maxLength={254}
        placeholder="E-mail autorizado no Resend" /></label>
      <label>Chave da API<input name="apiKey" disabled={!settings.editable} type="password" autoComplete="new-password" maxLength={253}
        required={!settings.hasKey} placeholder={settings.hasKey ? "Deixe em branco para manter a chave atual" : ""} /></label>
      <button disabled={action.busy || !settings.editable}>Salvar configuração</button>
      <button type="button" disabled={action.busy || !settings.hasKey || !settings.from}
        onClick={() => void action.run(() => post<{ message: string }>("teste-email", {}))}>Enviar teste para meu e-mail</button>
      <Feedback {...action} />
    </form>
  </section>;
}

export function Dashboard() {
  const [session, setSession] = useState<Session>();
  const [companyId, setCompanyId] = useState("");
  const [needLogin, setNeedLogin] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    api<Session>("sessao").then(result => { if (active) { setSession(result); setCompanyId(result.companies[0]?._id ?? ""); } }).catch(err => {
      if (!active) return;
      if (err instanceof RequestError && err.status === 401) setNeedLogin(true);
      else setError(err.message);
    });
    return () => { active = false; };
  }, []);

  const action = useAction();
  if (needLogin) return <p><Link href="/login">Entre para acessar a Área do Cliente</Link></p>;
  if (!session) return <p role={error ? "alert" : "status"}>{error || "Carregando sua sessão..."}</p>;
  const selected = session.companies.find(item => item._id === companyId);

  async function refreshCompanies() {
    const latest = await api<Session>("sessao");
    setSession(latest);
    setCompanyId(current => latest.companies.some(item => item._id === current) ? current : latest.companies[0]?._id ?? "");
  }

  return (
    <div className={styles.stack}>
      <div className={styles.rows}>
        <p>Olá, {session.name}.</p>
        <button type="button" disabled={action.busy} onClick={() => void action.run(async () => {
          await post("sair", {});
          window.location.replace("/login");
        })}>Sair</button>
      </div>
      <Feedback {...action} />
      {session.companies.length > 0 && <label className={styles.companySelector}>Empresa em uso
        <select value={companyId} onChange={event => setCompanyId(event.target.value)}>
          {session.companies.map(item => <option key={item._id} value={item._id}>{item.name}</option>)}
        </select>
      </label>}
      <ServiceInvoices
        key={companyId}
        company={selected}
        ncl={!!selected?.ncl || session.legacyNcl}
        apiEnabled={selected ? selected.apiEnabled !== false : session.legacyNcl}
        fiscal={!!selected || session.legacyNcl}
        permissions={session.permissions}
        administration={session.admin ? {
          users: <Administration section="users" onCompaniesChange={refreshCompanies} />,
          profiles: <Administration section="profiles" />,
          email: session.canManageEmail ? <EmailAdministration /> : undefined,
          companies: <Administration section="companies" onCompaniesChange={refreshCompanies} activeCompanyId={selected?._id}
            canManageCertificate={hasPermission(session.permissions, "certificate")} />,
        } : undefined}
        documents={selected ? <Invoices companyId={selected._id} /> : undefined}
      />
      {!session.admin && !session.linked && <p>Sua conta ainda não tem uma empresa vinculada.</p>}
    </div>
  );
}
