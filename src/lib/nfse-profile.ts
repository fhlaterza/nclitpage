export type BillingCustomer = {
  cnpj: string;
  name: string;
  phone: string;
  email: string;
  schedule: string;
  fixedAmount: number | null;
  hourlyRate: number | null;
  grossUp: number | null;
  template: string;
};

export type BillingProfile = {
  issuerCnpj: string;
  municipalRegistration: string;
  customers: BillingCustomer[];
};

export function businessDate(date = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(date);
}

export function previousMonth(date: string) {
  const previous = new Date(date.slice(0, 7) + "-01T12:00:00Z");
  previous.setUTCMonth(previous.getUTCMonth() - 1);
  return previous.toISOString().slice(0, 7);
}

export function descriptionFor(customer: BillingCustomer, reference: string, due: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(reference)) return "";
  const [year, month] = reference.split("-");
  const monthName = new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" })
    .format(new Date(`${reference}-01T12:00:00Z`));
  return customer.template
    .replaceAll("{year}", year)
    .replaceAll("{monthNumber}", month)
    .replaceAll("{monthName}", monthName)
    .replaceAll("{due}", due ? ` VENCIMENTO: ${due.split("-").reverse().join("/")}.` : "");
}
