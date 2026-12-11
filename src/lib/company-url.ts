export function companyUrl(path: string, companyId?: string) {
  if (!companyId) return path;
  return path + (path.includes("?") ? "&" : "?") + new URLSearchParams({ empresa: companyId }).toString();
}
