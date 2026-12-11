export type BillingCustomer = {
  cnpj: string;
  name: string;
  phone: string;
  email: string;
  address?: BillingAddress;
  fiscalContactSaved?: boolean;
  inactive?: boolean;
  observations?: string;
  schedule: string;
  fixedAmount: number | null;
  hourlyRate: number | null;
  grossUp: number | null;
  template: string;
};

export type BillingAddress = {
  municipalityCode: string;
  postalCode: string;
  street: string;
  number: string;
  complement: string;
  district: string;
};

export function withFiscalDefaults(customer: BillingCustomer): BillingCustomer {
  if (customer.cnpj !== "87689402000557" || customer.fiscalContactSaved) return customer;
  return {
    ...customer,
    phone: "1147724250",
    address: customer.address ?? {
      municipalityCode: "3505708",
      postalCode: "06421400",
      street: "PRESIDENTE CASTELO BRANCO",
      number: "11100",
      complement: "KM: 30.5; : P-36; : MODULO 01; ANEXO: A;",
      district: "JARDIM MARIA CRISTINA",
    },
  };
}

export const issuerFields = {
  municipalRegistration: { label: "Inscrição municipal", pattern: "[0-9]{1,15}" },
  municipality: { label: "Município emissor (IBGE)", pattern: "[0-9]{7}" },
  serviceMunicipality: { label: "Município da prestação (IBGE)", pattern: "[0-9]{7}" },
  series: { label: "Série da DPS reservada para esta integração (1 a 49999)", pattern: "[1-9][0-9]{0,4}" },
  nationalTaxCode: { label: "Código nacional do serviço", pattern: "[0-9]{6}" },
  municipalTaxCode: { label: "Código municipal do serviço (se aplicável)", pattern: "[0-9]{3}", optional: true },
  nbs: { label: "Código NBS", pattern: "[0-9]{9}" },
  simplesRate: { label: "Percentual total aproximado de tributos no Simples (ex. 9.00)", pattern: "[0-9]{1,2}([.][0-9]{1,2})?" },
} as const;

export type IssuerSettings = Record<keyof typeof issuerFields, string>;

export function parseIssuerSettings(input: Record<string, unknown>): IssuerSettings | null {
  const fields = {} as IssuerSettings;
  for (const [name, rule] of Object.entries(issuerFields)) {
    const value = input[name];
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    if (!(trimmed === "" && "optional" in rule) && !new RegExp("^" + rule.pattern + "$").test(trimmed)) return null;
    fields[name as keyof IssuerSettings] = trimmed;
  }
  if (Number(fields.series) > 49999) return null;
  fields.simplesRate = Number(fields.simplesRate).toFixed(2);
  return fields;
}

export type BillingProfile = {
  issuerCnpj: string;
  municipalRegistration: string;
  customers: BillingCustomer[];
  issuerSettings?: IssuerSettings;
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
