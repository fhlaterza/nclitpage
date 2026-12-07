import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { parseStringPromise } from "xml2js";
import type { Environment } from "./nfse-gateway";

type XmlValue = { [key: string]: XmlValue & string };
type Field = [label: string, value: string | undefined];

const formatDate = (value?: string) => value?.slice(0, 10).split("-").reverse().join("/");
const formatTimestamp = (value?: string) => value && `${formatDate(value)} ${value.slice(11, 19)}`;
const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(" / ");
const money = (value?: string) => value && Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const percent = (value?: string) => value && `${value.replace(".", ",")}%`;

export async function renderInvoiceSummary(xml: string, key: string, environment: Environment) {
  const tree = await parseStringPromise(xml, { explicitArray: false }) as XmlValue;
  const note = tree.NFSe?.infNFSe;
  const declaration = note?.DPS?.infDPS;
  if (!note || !declaration || note.$?.Id !== `NFS${key}`) throw new Error("XML da NFS-e inválido.");

  const service = declaration.serv?.cServ;
  const taxes = declaration.valores?.trib;
  const values = note.valores;
  const lookup = `https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=${key}`;
  const qr = await QRCode.toBuffer(lookup, { width: 220, margin: 4, errorCorrectionLevel: "M" });

  const pdf = new PDFDocument({ size: "A4", margin: 10, info: { Title: `Espelho NFS-e ${note.nNFSe ?? key}` } });
  const chunks: Buffer[] = [];
  const left = 14;
  const width = pdf.page.width - 2 * left;
  let y = 12;
  const generated = new Promise<Buffer>((resolve, reject) => {
    pdf.on("data", (chunk: Buffer) => chunks.push(chunk));
    pdf.on("error", reject);
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
  });

  function bandeau(title: string) {
    pdf.rect(left, y, width, 13).fillAndStroke("#ebebeb", "#303030");
    pdf.fillColor("black").font("Helvetica-Bold").fontSize(7).text(title, left + 4, y + 3, { lineBreak: false });
    y += 15;
  }

  function row(fields: Field[], rowWidth = width) {
    const column = rowWidth / fields.length;
    fields.forEach(([label, value], index) => {
      const x = left + 4 + column * index;
      pdf.font("Helvetica-Bold").fontSize(6.5).text(label, x, y, { width: column - 8, lineBreak: false });
      pdf.font("Helvetica").fontSize(8).text(value || "-", x, y + 9, { width: column - 8, height: 10, ellipsis: true });
    });
    y += 22;
  }

  function multiline(label: string, value?: string, maxHeight = 90) {
    if (!value) return;
    pdf.font("Helvetica-Bold").fontSize(7).text(label, left + 4, y, { lineBreak: false });
    pdf.font("Helvetica").fontSize(8);
    const options = { width: width - 8, lineGap: 1 };
    const height = Math.min(maxHeight, Math.ceil(pdf.heightOfString(value, options)) + 1);
    pdf.text(value, left + 4, y + 10, { ...options, height, ellipsis: true });
    y += height + 14;
  }

  function person(label: string, data?: XmlValue, address?: XmlValue, municipality?: string, municipalId?: string) {
    if (!data) {
      bandeau(`${label} NÃO IDENTIFICADO NA NFS-e`);
      return;
    }
    bandeau(label);
    row([["Nome empresarial", data.xNome], ["CNPJ / CPF / NIF", data.CNPJ ?? data.CPF ?? data.NIF]]);
    row([["Inscrição municipal", municipalId ?? data.IM], ["Telefone", data.fone], ["E-mail", data.email]]);
    if (address) {
      const national = address.endNac ?? address;
      row([["Município / UF", join(municipality, national.UF)], ["Código IBGE / CEP", join(national.cMun, national.CEP)]]);
      multiline("Endereço", [address.xLgr, address.nro, address.xCpl, address.xBairro].filter(Boolean).join(", "), 20);
    }
  }

  pdf.lineWidth(0.5);
  bandeau("NFS-e NACIONAL");
  pdf.font("Helvetica-Bold").fontSize(13).text("Espelho da NFS-e", left, y + 2, { width, align: "center" });
  pdf.font("Helvetica").fontSize(7).text("Conferência do XML autorizado", left, y + 19, { width, align: "center" });
  y += 34;
  if (environment === "test") {
    pdf.font("Helvetica-Bold").fontSize(9).fillColor("#ad1515").text("NFS-e SEM VALIDADE JURÍDICA", left, y, { width, align: "center" });
    pdf.fillColor("black");
    y += 15;
  }

  bandeau("IDENTIFICAÇÃO DA NFS-e");
  const headerWidth = width - 120;
  row([["Chave de acesso", key]], headerWidth);
  pdf.image(qr, left + width - 87, y - 21, { width: 58, height: 58, link: lookup });
  pdf.font("Helvetica").fontSize(6.5).text("Consultar no Portal Nacional", left + width - 116, y + 39, {
    width: 113, align: "center", link: lookup, underline: true,
  });
  row([["Número da NFS-e", note.nNFSe], ["Competência", formatDate(declaration.dCompet)], ["Emissão da NFS-e", formatTimestamp(note.dhProc)]], headerWidth);
  row([["Número / série da DPS", join(declaration.nDPS, declaration.serie)], ["Emissão da DPS", formatTimestamp(declaration.dhEmi)], ["Município emissor", note.xLocEmi]], headerWidth);
  row([["Emitente", declaration.tpEmit === "1" ? "Prestador" : declaration.tpEmit], ["Situação", note.cStat === "100" ? "NFS-e gerada" : note.cStat], ["Ambiente gerador / tipo", join(note.ambGer, declaration.tpAmb)]], headerWidth);

  person("PRESTADOR / FORNECEDOR", note.emit, note.emit?.enderNac, note.xLocEmi, declaration.prest?.IM);
  const regime = declaration.prest?.regTrib;
  row([["Simples Nacional", regime?.opSimpNac === "3" ? "Optante - ME/EPP" : regime?.opSimpNac],
    ["Regime de apuração", regime?.regApTribSN === "1" ? "Tributos federais e municipais pelo Simples Nacional" : regime?.regApTribSN]]);
  person("TOMADOR / ADQUIRENTE", declaration.toma, declaration.toma?.end);
  person("DESTINATÁRIO", declaration.dest ?? declaration.IBSCBS?.dest, (declaration.dest ?? declaration.IBSCBS?.dest)?.end);
  person("INTERMEDIÁRIO", declaration.interm, declaration.interm?.end);

  bandeau("SERVIÇO PRESTADO");
  row([["Tributação nacional / municipal", join(service?.cTribNac, service?.cTribMun)], ["NBS", service?.cNBS], ["Local da prestação", note.xLocPrestacao]]);
  multiline("Descrição do código de tributação", note.xTribNac, 26);
  multiline("Descrição do serviço", service?.xDescServ, 100);
  bandeau("TRIBUTAÇÃO MUNICIPAL (ISSQN)");
  row([["Tipo de tributação", taxes?.tribMun?.tribISSQN === "1" ? "Operação tributável" : taxes?.tribMun?.tribISSQN],
    ["Município de incidência", note.xLocIncid], ["Retenção", taxes?.tribMun?.tpRetISSQN === "1" ? "Não retido" : taxes?.tribMun?.tpRetISSQN]]);
  row([["Base de cálculo", money(values?.vBC)], ["Alíquota aplicada", percent(values?.pAliqAplic)], ["ISSQN apurado", money(values?.vISSQN)]]);
  bandeau("TRIBUTAÇÃO FEDERAL");
  row([["PIS/COFINS - CST", taxes?.tribFed?.piscofins?.CST],
    ["Retenção", taxes?.tribFed?.piscofins?.tpRetPisCofins === "0" ? "PIS, COFINS e CSLL não retidos" : taxes?.tribFed?.piscofins?.tpRetPisCofins],
    ["Alíquota informada do Simples", percent(taxes?.totTrib?.pTotTribSN)]]);
  bandeau("VALOR DA NFS-e");
  row([["Valor do serviço", money(declaration.valores?.vServPrest?.vServ)], ["Retenções", money(values?.vTotalRet)], ["Valor líquido", money(values?.vLiq)]]);
  multiline("Informações complementares", note.xOutInf, 26);

  pdf.rect(left, 12, width, y - 12).stroke();
  pdf.end();
  return generated;
}
