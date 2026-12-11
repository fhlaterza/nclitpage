import { apresentar, formatarPercentualOuTraco, prepararNFSe, renderizarDanfse } from "danfse-core";
import { parseStringPromise } from "xml2js";
import type { SituacaoNotaTipo } from "danfse-core";
import type { Environment } from "./nfse-gateway";

type AuthorizedXml = {
  NFSe?: {
    infNFSe?: {
      $?: { Id?: string };
      ambGer?: string;
      cStat?: string;
      emit?: { IM?: string };
      DPS?: {
        infDPS?: {
          tpAmb?: string;
          prest?: { IM?: string };
          valores?: { trib?: { totTrib?: { pTotTribSN?: string } } };
        };
      };
    };
  };
};

export async function renderDanfse(xml: string, key: string, environment: Environment, situation: SituacaoNotaTipo = "valida") {
  const parsed = await parseStringPromise(xml, { explicitArray: false }) as AuthorizedXml;
  const note = parsed.NFSe?.infNFSe;
  const declaration = note?.DPS?.infDPS;
  if (note?.$?.Id !== `NFS${key}` || !declaration || declaration.tpAmb !== (environment === "test" ? "2" : "1")) {
    throw new Error("O XML não corresponde à chave e ao ambiente da NFS-e.");
  }

  const document = apresentar(prepararNFSe(xml, situation));
  document.Canhoto.Visivel = true;
  document.Cabecalho.AmbienteGerador = note.ambGer ?? "-";
  document.Cabecalho.TipoAmbiente = declaration.tpAmb;
  document.Partes.Emitente.InscricaoMunicipal = note.emit?.IM ?? declaration.prest?.IM ?? "-";
  if (situation === "cancelada") document.Acesso.Situacao = "NFS-e Cancelada";
  else if (situation === "substituida") document.Acesso.Situacao = "NFS-e Substituída";
  else if (note.cStat === "100") document.Acesso.Situacao = "NFS-e Gerada";

  const simplesRate = declaration.valores?.trib?.totTrib?.pTotTribSN;
  if (simplesRate && /^\d+(\.\d+)?$/.test(simplesRate)) {
    const summary = document.InformacoesComplementares;
    const previousLine = summary.LinhaTributos;
    const rateLine = `Totais Aproximados dos Tributos cfe. Lei nº 12.741/2012: Alíquota no Simples Nacional: ${formatarPercentualOuTraco(Number(simplesRate))}`;
    if (previousLine) {
      summary.Conteudo = summary.Conteudo.replace(previousLine, rateLine);
      summary.ConteudoOriginal = summary.ConteudoOriginal.replace(previousLine, rateLine);
    }
    summary.LinhaTributos = rateLine;
  }
  if (environment === "test") {
    document.MarcaDagua.Texto = "NFS-e SEM VALIDADE JURÍDICA";
  }

  // The renderer measures single-line WinAnsi text before wrapping long fields.
  const printable: typeof document = JSON.parse(JSON.stringify(document), (_key, value: unknown) =>
    typeof value === "string" ? value.replace(/[\t\r\n]+/g, " ") : value,
  );
  return renderizarDanfse(printable);
}
