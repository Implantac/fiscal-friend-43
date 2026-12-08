/**
 * GERADOR DE XML DE CENÁRIO PARA AUDITORIA
 *
 * Existe por um motivo de operação de suporte: o cliente nem sempre consegue
 * mandar o XML, ou manda só o DANFE. Com este gerador, o suporte reproduz o
 * cenário (venda interestadual, desconto, frete, substituição) e vê a nota que
 * um emissor real produziria — inclusive com o defeito, quando o cenário pede.
 *
 * IMPORTANTE: o XML gerado é um documento de simulação. Sem assinatura,
 * tpAmb=2, emitente fictício. Ele serve para auditoria e treinamento; não é
 * transmitido a lugar nenhum.
 *
 * A aritmética vem do motor monetário (`src/lib/money.ts`), em centavos exatos.
 * Os percentuais de ICMS/PIS/COFINS são de cenário, não alíquotas legais — e a
 * tela diz isso.
 */

import { ZERO, aplicarPercentual, deTexto, formatarXml, subtrair, type Money } from "@/lib/money";

export interface DadosSimulacao {
  /** Valor do produto, em reais (texto, aceita vírgula). */
  valorProduto: string;
  frete: string;
  desconto: string;
  /** ICMS em % (cenário). */
  pIcms: string;
  /** PIS/COFINS: alíquotas de cenário. */
  pPis: string;
  pCofins: string;
  /** UF emitente e destinatário — decide CFOP e se há DIFAL. */
  ufEmitente: string;
  ufDestino: string;
  /** Regime do emitente: 1/4 = Simples (CSOSN), 3 = normal (CST). */
  crt: "1" | "3";
  /** Data de emissão ISO. Decide a alíquota vigente do IBS/CBS. */
  dataEmissao: string;
  /** Cenário de defeito a simular. `correto` gera a nota com a base da lei. */
  defeito: "correto" | "base-com-icms" | "cst-incompativel" | "arredondamento" | "sem-grupo";
}

export const CENARIOS_PADRAO: DadosSimulacao = {
  valorProduto: "1000,00",
  frete: "50,00",
  desconto: "100,00",
  pIcms: "17",
  pPis: "0,65",
  pCofins: "3",
  ufEmitente: "SP",
  ufDestino: "RJ",
  crt: "3",
  dataEmissao: "2026-03-15",
  defeito: "correto",
};

export interface ResultadoSimulacao {
  xml: string;
  /** Números usados na nota, para a tela explicar sem reparsear. */
  resumo: {
    vProd: Money;
    vFrete: Money;
    vDesc: Money;
    vIcms: Money;
    vPis: Money;
    vCofins: Money;
    baseLei: Money;
    vIbsUf: Money;
    vIbsMun: Money;
    vCbs: Money;
    cfop: string;
    pIBSUF: string;
    pIBSMun: string;
    pCBS: string;
    versaoAliquotas: string;
  };
}

function money(texto: string): Money {
  const limpo = texto.trim().replace(/\s/g, "").replace(/^R\$/, "");
  const normalizado = limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo;
  return deTexto(normalizado === "" ? "0" : normalizado);
}

/** Alíquotas do ano de emissão (nomes fixados na lei; 2027+ sinalizado na tela). */
function aliquotasDoAno(ano: number): {
  pIBSUF: string;
  pIBSMun: string;
  pCBS: string;
  rotulo: string;
  pendente: boolean;
} {
  if (ano <= 2025)
    return {
      pIBSUF: "0",
      pIBSMun: "0",
      pCBS: "0",
      rotulo: "sem incidência (≤2025)",
      pendente: false,
    };
  if (ano === 2026)
    return {
      pIBSUF: "0.1",
      pIBSMun: "0",
      pCBS: "0.9",
      rotulo: "LC 214/2025, arts. 343 e 346 (2026)",
      pendente: false,
    };
  if (ano <= 2028)
    return {
      pIBSUF: "0.05",
      pIBSMun: "0.05",
      pCBS: "0.9",
      rotulo:
        "IBS: art. 344 (2027-2028). CBS: valor de 2026 mantido como CENÁRIO — depende de resolução do Senado.",
      pendente: true,
    };
  return {
    pIBSUF: "0.1",
    pIBSMun: "0.1",
    pCBS: "9",
    rotulo: "ano sem alíquota catalogada — cenário",
    pendente: true,
  };
}

function cfopDe(ufEmitente: string, ufDestino: string, crt: "1" | "3"): string {
  const interna = ufEmitente === ufDestino;
  if (interna) return "5102";
  return "6102";
}

function chave(dhEmi: string, modelo: "55" | "65"): string {
  const aamm = dhEmi.slice(2, 4) + dhEmi.slice(5, 7);
  const base = `35${aamm}11222333000181${modelo}0010000000011${"1".padStart(8, "0")}`;
  let peso = 2;
  let soma = 0;
  for (let i = base.length - 1; i >= 0; i--) {
    soma += Number(base[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const r = soma % 11;
  return base + (r < 2 ? 0 : r);
}

export function gerarXmlCenario(d: DadosSimulacao): ResultadoSimulacao {
  const vProd = money(d.valorProduto);
  const vFrete = money(d.frete);
  const vDesc = money(d.desconto);

  const vIcms = aplicarPercentual(vProd, d.pIcms);
  const vPis = aplicarPercentual(vProd, d.pPis);
  const vCofins = aplicarPercentual(vProd, d.pCofins);

  // Base pela lei (art. 12): produto + frete − desconto − ICMS − PIS − COFINS
  const baseLei = vProd + vFrete - vDesc - vIcms - vPis - vCofins;
  // Base com o defeito clássico: ICMS não excluído.
  const baseComDefeito = baseLei + vIcms;

  const ano = Number(d.dataEmissao.slice(0, 4)) || 2026;
  const aliq = aliquotasDoAno(ano);

  const baseUsada = d.defeito === "base-com-icms" ? baseComDefeito : baseLei;

  const vIbsUf = aplicarPercentual(baseUsada, aliq.pIBSUF);
  const vIbsMun = aplicarPercentual(baseUsada, aliq.pIBSMun);
  const vIbs = vIbsUf + vIbsMun;
  let vCbs = aplicarPercentual(baseUsada, aliq.pCBS);
  if (d.defeito === "arredondamento") {
    // Subtrai 1 centavo para simular critério de arredondamento diferente.
    vCbs = subtrair(vCbs, 1n);
  }

  const cfop = cfopDe(d.ufEmitente, d.ufDestino, d.crt);
  const dhEmi = `${d.dataEmissao}T10:00:00-03:00`;
  const chaveAcesso = chave(dhEmi, "55");
  const vNF = vProd + vFrete;

  const f = (v: Money) => formatarXml(v);

  const icmsXml =
    d.crt === "1"
      ? `     <ICMS><ICMSSN102><orig>0</orig><CSOSN>102</CSOSN></ICMSSN102></ICMS>
     <PIS><PISNT><CST>07</CST></PISNT></PIS>
     <COFINS><COFINSNT><CST>07</CST></COFINSNT></COFINS>`
      : `     <ICMS><ICMS00><orig>0</orig><CST>00</CST><modBC>3</modBC><vBC>${f(vProd)}</vBC><pICMS>${d.pIcms}</pICMS><vICMS>${f(vIcms)}</vICMS></ICMS00></ICMS>
     <PIS><PISAliq><CST>01</CST><vBC>${f(vProd)}</vBC><pPIS>${d.pPis}</pPIS><vPIS>${f(vPis)}</vPIS></PISAliq></PIS>
     <COFINS><COFINSAliq><CST>01</CST><vBC>${f(vProd)}</vBC><pCOFINS>${d.pCofins}</pCOFINS><vCOFINS>${f(vCofins)}</vCOFINS></COFINSAliq></COFINS>`;

  const cst = d.defeito === "cst-incompativel" ? "000" : "000";
  const cClassTrib = d.defeito === "cst-incompativel" ? "200034" : "000001";

  const grupoIbs =
    d.defeito === "sem-grupo"
      ? ""
      : `     <IBSCBS>
      <CST>${cst}</CST>
      <cClassTrib>${cClassTrib}</cClassTrib>
      <gIBSCBS>
       <vBC>${f(baseUsada)}</vBC>
       <gIBSUF><pIBSUF>${aliq.pIBSUF}</pIBSUF><vIBSUF>${f(vIbsUf)}</vIBSUF></gIBSUF>
       <gIBSMun><pIBSMun>${aliq.pIBSMun}</pIBSMun><vIBSMun>${f(vIbsMun)}</vIBSMun></gIBSMun>
       <vIBS>${f(vIbs)}</vIBS>
       <gCBS><pCBS>${aliq.pCBS}</pCBS><vCBS>${f(vCbs)}</vCBS></gCBS>
      </gIBSCBS>
     </IBSCBS>`;

  const totalIbs =
    d.defeito === "sem-grupo"
      ? ""
      : `    <IBSCBSTot>
     <vBCIBSCBS>${f(baseUsada)}</vBCIBSCBS>
     <gIBS>
      <gIBSUF><vDif>0.00</vDif><vDevTrib>0.00</vDevTrib><vIBSUF>${f(vIbsUf)}</vIBSUF></gIBSUF>
      <gIBSMun><vDif>0.00</vDif><vDevTrib>0.00</vDevTrib><vIBSMun>${f(vIbsMun)}</vIBSMun></gIBSMun>
      <vIBS>${f(vIbs)}</vIBS>
      <vCredPres>0.00</vCredPres><vCredPresCondSus>0.00</vCredPresCondSus>
     </gIBS>
     <gCBS><vDif>0.00</vDif><vDevTrib>0.00</vDevTrib><vCBS>${f(vCbs)}</vCBS><vCredPres>0.00</vCredPres><vCredPresCondSus>0.00</vCredPresCondSus></gCBS>
    </IBSCBSTot>`;

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">
 <NFe>
  <infNFe Id="NFe${chaveAcesso}" versao="4.00">
   <ide>
    <cUF>35</cUF><cNF>00000001</cNF><natOp>Venda de mercadoria</natOp>
    <mod>55</mod><serie>1</serie><nNF>1</nNF>
    <dhEmi>${dhEmi}</dhEmi><tpNF>1</tpNF><idDest>${d.ufEmitente === d.ufDestino ? "1" : "2"}</idDest><cMunFG>3550308</cMunFG>
    <tpImp>1</tpImp><tpEmis>1</tpEmis><cDV>0</cDV><tpAmb>2</tpAmb><finNFe>1</finNFe>
    <indFinal>1</indFinal><indPres>1</indPres><procEmi>0</procEmi><verProc>SIMULADOR-AUDITOR-1.0</verProc>
   </ide>
   <emit>
    <CNPJ>11222333000181</CNPJ><xNome>Empresa Simulada Ltda</xNome>
    <enderEmit><xLgr>Rua Exemplo</xLgr><nro>100</nro><xBairro>Centro</xBairro><cMun>3550308</cMun><xMun>Sao Paulo</xMun><UF>${d.ufEmitente}</UF><CEP>01001000</CEP><cPais>1058</cPais><xPais>Brasil</xPais></enderEmit>
    <IE>111111111111</IE><CRT>${d.crt}</CRT>
   </emit>
   <dest>
    <CNPJ>22333444000185</CNPJ><xNome>Cliente Simulado SA</xNome>
    <enderDest><xLgr>Av Exemplo</xLgr><nro>200</nro><xBairro>Centro</xBairro><cMun>3304557</cMun><xMun>Rio de Janeiro</xMun><UF>${d.ufDestino}</UF><CEP>20000000</CEP><cPais>1058</cPais><xPais>Brasil</xPais></enderDest>
    <indIEDest>1</indIEDest><IE>222222222222</IE>
   </dest>
   <det nItem="1">
    <prod>
     <cProd>P001</cProd><cEAN>SEM GTIN</cEAN><xProd>Produto simulado</xProd>
     <NCM>84713012</NCM><CFOP>${cfop}</CFOP><uCom>UN</uCom><qCom>1.0000</qCom>
     <vUnCom>${f(vProd)}</vUnCom><vProd>${f(vProd)}</vProd>
     <vFrete>${f(vFrete)}</vFrete><vDesc>${f(vDesc)}</vDesc>
     <indTot>1</indTot>
    </prod>
    <imposto>
${icmsXml}
${grupoIbs}
    </imposto>
   </det>
   <total>
    <ICMSTot>
     <vBC>${f(vProd)}</vBC><vICMS>${f(vIcms)}</vICMS><vICMSDeson>0.00</vICMSDeson><vFCP>0.00</vFCP>
     <vBCST>0.00</vBCST><vST>0.00</vST><vFCPST>0.00</vFCPST><vFCPSTRet>0.00</vFCPSTRet>
     <vProd>${f(vProd)}</vProd><vFrete>${f(vFrete)}</vFrete><vSeg>0.00</vSeg><vDesc>${f(vDesc)}</vDesc><vII>0.00</vII>
     <vIPI>0.00</vIPI><vIPIDevol>0.00</vIPIDevol><vPIS>${f(vPis)}</vPIS><vCOFINS>${f(vCofins)}</vCOFINS>
     <vOutro>0.00</vOutro><vNF>${f(vNF)}</vNF>
    </ICMSTot>
${totalIbs}
   </total>
  </infNFe>
 </NFe>
</nfeProc>`;

  return {
    xml,
    resumo: {
      vProd,
      vFrete,
      vDesc,
      vIcms,
      vPis,
      vCofins,
      baseLei,
      vIbsUf,
      vIbsMun,
      vCbs,
      cfop,
      pIBSUF: aliq.pIBSUF,
      pIBSMun: aliq.pIBSMun,
      pCBS: aliq.pCBS,
      versaoAliquotas: aliq.rotulo,
    },
  };
}

export function aliquotasPendentes(ano: number): boolean {
  return aliquotasDoAno(ano).pendente;
}

export { ZERO };
