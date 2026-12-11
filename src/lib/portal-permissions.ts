export const permissionGroups = [
  { key: "registrations", label: "Cadastros", items: [
    { key: "users", label: "Usuários" },
    { key: "profiles", label: "Perfis" },
    { key: "accessCompanies", label: "Empresas com acesso ao portal" },
    { key: "companies", label: "Empresas · Tomadores" },
    { key: "certificate", label: "Certificados" },
    { key: "issuer", label: "Dados do emissor" },
  ] },
  { key: "invoices", label: "NFS-e", items: [
    { key: "issue", label: "Emissão de NFS-e" },
    { key: "lookup", label: "Consulta NFS-e" },
    { key: "history", label: "Histórico de Emissões" },
    { key: "cancel", label: "Cancelamento" },
  ] },
  { key: "integrations", label: "Integrações", items: [{ key: "api", label: "Meu Swagger" }] },
  { key: "files", label: "Documentos", items: [{ key: "documents", label: "XML de NF-e e NFC-e" }] },
  { key: "help", label: "Ajuda", items: [{ key: "faq", label: "FAQ" }, { key: "support", label: "Suporte" }] },
] as const;

type Group = (typeof permissionGroups)[number];
export type Permission = Group["key"] | Group["items"][number]["key"];
export type Scope = "ncl" | "company";
export const allPermissions: Permission[] = permissionGroups.flatMap(group => [group.key, ...group.items.map(item => item.key)]);
export const nclOnlyPermissions: readonly Permission[] = ["users", "profiles", "accessCompanies"];

export function defaultPermissions(scope: Scope) {
  return allPermissions.filter(key => scope === "ncl" || !nclOnlyPermissions.includes(key));
}

export function hasPermission(permissions: readonly Permission[], permission: Permission) {
  const parent = permissionGroups.find(group => group.items.some(item => item.key === permission));
  return permissions.includes(permission) && (!parent || permissions.includes(parent.key));
}

export function parsePermissions(values: unknown, scope: Scope) {
  if (!Array.isArray(values)) return null;
  const allowed = defaultPermissions(scope);
  if (values.some(value => !allowed.includes(value))) return null;
  return [...new Set<Permission>(values)];
}
