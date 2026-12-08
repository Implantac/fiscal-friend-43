/**
 * AMOSTRAS DE XML PARA AUDITORIA E DEMONSTRAÇÃO
 *
 * Cada amostra reproduz um defeito real de emissão, com os números fechados
 * para que a auditoria possa ser verificada à mão:
 *
 *   correta          — base composta pela lei, valores e totais fechando.
 *   base_com_icms    — o clássico: ICMS "por dentro" entrou na base do IBS/CBS.
 *                      A SEFAZ autoriza (UB16-10 não existe no autorizador),
 *                      mas o imposto sai errado. É o achado que dá sentido ao produto.
 *   cst_incompativel — CST 000 com cClassTrib de alíquota reduzida (rejeição 1024).
 *   arredondamento   — vCBS 1 centavo abaixo de base × alíquota.
 *   sem_grupo        — nota de 2026 sem o grupo IBSCBS (omissão legal sem rejeição).
 *
 * Os CNPJs e a chave são fictícios. Nada aqui é documento fiscal real.
 */

export interface OpcoesAmostra {
  /** Data de emissão (ISO). Padrão: 2026-03-15T10:00:00-03:00. */
  dhEmi?: string;
  modelo?: "55" | "65";
}

function chaveFicticia(
  ano: string,
  cnpj: string,
  modelo: string,
  serie: string,
  numero: string,
): string {
  const base = `35${ano}${cnpj}${modelo}${serie}${numero.padStart(9, "0")}1${"1".padStart(8, "0")}`;
  // DV só para a chave ter 44 dígitos plausíveis; a auditoria não valida DV.
  let peso = 2;
  let soma = 0;
  for (let i = base.length - 1; i >= 0; i--) {
    soma += Number(base[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const r = soma % 11;
  return base + (r < 2 ? 0 : 11 - r);
}

const CNPJ = "11222333000181";

function cabecalho(o: OpcoesAmostra, numero: string): string {
  const modelo = o.modelo ?? "55";
  const dhEmi = o.dhEmi ?? "2026-03-15T10:00:00-03:00";
  const aamm = dhEmi.slice(2, 4) + dhEmi.slice(5, 7);
  const chave = chaveFicticia(aamm, CNPJ, modelo, "001", numero);
  return `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">
 <NFe>
  <infNFe Id="NFe${chave}" versao="4.00">
   <ide>
    <cUF>35</cUF><cNF>00000001</cNF><natOp>Venda de mercadoria</natOp>
    <mod>${modelo}</mod><serie>1</serie><nNF>${numero}</nNF>
    <dhEmi>${dhEmi}</dhEmi><tpNF>1</tpNF><idDest>1</idDest><cMunFG>3550308</cMunFG>
    <tpImp>1</tpImp><tpEmis>1</tpEmis><cDV>0</cDV><tpAmb>2</tpAmb><finNFe>1</finNFe>
    <indFinal>1</indFinal><indPres>1</indPres><procEmi>0</procEmi><verProc>ERP-AMOSTRA-1.0</verProc>
   </ide>
   <emit>
    <CNPJ>${CNPJ}</CNPJ><xNome>Empresa Exemplo Ltda</xNome>
    <enderEmit><xLgr>Rua Exemplo</xLgr><nro>100</nro><xBairro>Centro</xBairro><cMun>3550308</cMun><xMun>Sao Paulo</xMun><UF>SP</UF><CEP>01001000</CEP><cPais>1058</cPais><xPais>Brasil</xPais></enderEmit>
    <IE>111111111111</IE><CRT>3</CRT>
   </emit>
   <dest>
    <CNPJ>22333444000185</CNPJ><xNome>Cliente Exemplo SA</xNome>
    <enderDest><xLgr>Av Exemplo</xLgr><nro>200</nro><xBairro>Centro</xBairro><cMun>3304557</cMun><xMun>Rio de Janeiro</xMun><UF>RJ</UF><CEP>20000000</CEP><cPais>1058</cPais><xPais>Brasil</xPais></enderDest>
    <indIEDest>1</indIEDest><IE>222222222222</IE>
   </dest>`;
}

function icmsPadrao(): string {
  // ICMS 17% sobre 1010,00 = 171,70
  return `     <ICMS><ICMS00><orig>0</orig><CST>00</CST><modBC>3</modBC><vBC>1010.00</vBC><pICMS>17.0000</pICMS><vICMS>171.70</vICMS></ICMS00></ICMS>
     <PIS><PISNT><CST>07</CST></PISNT></PIS>
     <COFINS><COFINSNT><CST>07</CST></COFINSNT></COFINS>`;
}

function icmsComPisCofins(): string {
  // ICMS 17% sobre 1010,00 = 171,70; PIS 0,65% = 6,57; COFINS 3% = 30,30
  return `     <ICMS><ICMS00><orig>0</orig><CST>00</CST><modBC>3</modBC><vBC>1010.00</vBC><pICMS>17.0000</pICMS><vICMS>171.70</vICMS></ICMS00></ICMS>
     <PIS><PISAliq><CST>01</CST><vBC>1010.00</vBC><pPIS>0.6500</pPIS><vPIS>6.57</vPIS></PISAliq></PIS>
     <COFINS><COFINSAliq><CST>01</CST><vBC>1010.00</vBC><pCOFINS>3.0000</pCOFINS><vCOFINS>30.30</vCOFINS></COFINSAliq></COFINS>`;
}

function ibsCbs(opcoes: {
  vBC: string;
  pIBSUF: string;
  vIBSUF: string;
  pIBSMun?: string;
  vIBSMun?: string;
  vIBS: string;
  pCBS: string;
  vCBS: string;
  cst?: string;
  cClassTrib?: string;
}): string {
  const pIBSMun = opcoes.pIBSMun ?? "0.0000";
  const vIBSMun = opcoes.vIBSMun ?? "0.00";
  return `     <IBSCBS>
      <CST>${opcoes.cst ?? "000"}</CST>
      <cClassTrib>${opcoes.cClassTrib ?? "000001"}</cClassTrib>
      <gIBSCBS>
       <vBC>${opcoes.vBC}</vBC>
       <gIBSUF><pIBSUF>${opcoes.pIBSUF}</pIBSUF><vIBSUF>${opcoes.vIBSUF}</vIBSUF></gIBSUF>
       <gIBSMun><pIBSMun>${pIBSMun}</pIBSMun><vIBSMun>${vIBSMun}</vIBSMun></gIBSMun>
       <vIBS>${opcoes.vIBS}</vIBS>
       <gCBS><pCBS>${opcoes.pCBS}</pCBS><vCBS>${opcoes.vCBS}</vCBS></gCBS>
      </gIBSCBS>
     </IBSCBS>`;
}

function totais(opcoes: {
  vBC: string;
  vIBSUF: string;
  vIBSMun: string;
  vIBS: string;
  vCBS: string;
  vNF: string;
  vNFTot?: string;
}): string {
  return `   <total>
    <ICMSTot>
     <vBC>1010.00</vBC><vICMS>171.70</vICMS><vICMSDeson>0.00</vICMSDeson><vFCP>0.00</vFCP>
     <vBCST>0.00</vBCST><vST>0.00</vST><vFCPST>0.00</vFCPST><vFCPSTRet>0.00</vFCPSTRet>
     <vProd>1000.00</vProd><vFrete>50.00</vFrete><vSeg>20.00</vSeg><vDesc>100.00</vDesc><vII>0.00</vII>
     <vIPI>0.00</vIPI><vIPIDevol>0.00</vIPIDevol><vPIS>6.57</vPIS><vCOFINS>30.30</vCOFINS>
     <vOutro>40.00</vOutro><vNF>${opcoes.vNF}</vNF>
    </ICMSTot>
    <IBSCBSTot>
     <vBCIBSCBS>${opcoes.vBC}</vBCIBSCBS>
     <gIBS>
      <gIBSUF><vDif>0.00</vDif><vDevTrib>0.00</vDevTrib><vIBSUF>${opcoes.vIBSUF}</vIBSUF></gIBSUF>
      <gIBSMun><vDif>0.00</vDif><vDevTrib>0.00</vDevTrib><vIBSMun>${opcoes.vIBSMun}</vIBSMun></gIBSMun>
      <vIBS>${opcoes.vIBS}</vIBS>
      <vCredPres>0.00</vCredPres><vCredPresCondSus>0.00</vCredPresCondSus>
     </gIBS>
     <gCBS><vDif>0.00</vDif><vDevTrib>0.00</vDevTrib><vCBS>${opcoes.vCBS}</vCBS><vCredPres>0.00</vCredPres><vCredPresCondSus>0.00</vCredPresCondSus></gCBS>
    </IBSCBSTot>
   </total>`;
}

const PROD = `   <det nItem="1">
    <prod>
     <cProd>P001</cProd><cEAN>SEM GTIN</cEAN><xProd>Produto de exemplo</xProd>
     <NCM>84713012</NCM><CFOP>6102</CFOP><uCom>UN</uCom><qCom>10.0000</qCom>
     <vUnCom>100.0000</vUnCom><vProd>1000.00</vProd>
     <vFrete>50.00</vFrete><vSeg>20.00</vSeg><vDesc>100.00</vDesc><vOutro>40.00</vOutro>
     <indTot>1</indTot>
    </prod>`;

function fechar(_numero: string): string {
  return `  </infNFe>
 </NFe>
</nfeProc>`;
}

/* ------------------------------------------------------------------ amostras */

export function amostraCorreta(o: OpcoesAmostra = {}): string {
  // Base = 1000 + 50 + 20 + 40 − 100 − 171,70(ICMS) − 6,57(PIS) − 30,30(COFINS) = 801,43
  return [
    cabecalho(o, "1"),
    PROD,
    "    <imposto>",
    icmsComPisCofins(),
    ibsCbs({
      vBC: "801.43",
      pIBSUF: "0.1000",
      vIBSUF: "0.80",
      vIBS: "0.80",
      pCBS: "0.9000",
      vCBS: "7.21",
    }),
    "    </imposto>",
    "   </det>",
    totais({
      vBC: "801.43",
      vIBSUF: "0.80",
      vIBSMun: "0.00",
      vIBS: "0.80",
      vCBS: "7.21",
      vNF: "1010.00",
    }),
    fechar("1"),
  ].join("\n");
}

export function amostraBaseComIcms(o: OpcoesAmostra = {}): string {
  // Base errada = 1000+50+20+40 −100 −6,57 −30,30 = 973,13 (ICMS de 171,70 NÃO excluído)
  return [
    cabecalho(o, "2"),
    PROD,
    "    <imposto>",
    icmsComPisCofins(),
    ibsCbs({
      vBC: "973.13",
      pIBSUF: "0.1000",
      vIBSUF: "0.97",
      vIBS: "0.97",
      pCBS: "0.9000",
      vCBS: "8.76",
    }),
    "    </imposto>",
    "   </det>",
    totais({
      vBC: "973.13",
      vIBSUF: "0.97",
      vIBSMun: "0.00",
      vIBS: "0.97",
      vCBS: "8.76",
      vNF: "1010.00",
    }),
    fechar("2"),
  ].join("\n");
}

export function amostraCstIncompativel(o: OpcoesAmostra = {}): string {
  // CST 000 com cClassTrib 200034 (que pertence ao CST 200) → rejeição 1024
  return [
    cabecalho(o, "3"),
    PROD,
    "    <imposto>",
    icmsComPisCofins(),
    ibsCbs({
      vBC: "801.43",
      pIBSUF: "0.1000",
      vIBSUF: "0.80",
      vIBS: "0.80",
      pCBS: "0.9000",
      vCBS: "7.21",
      cst: "000",
      cClassTrib: "200034",
    }),
    "    </imposto>",
    "   </det>",
    totais({
      vBC: "801.43",
      vIBSUF: "0.80",
      vIBSMun: "0.00",
      vIBS: "0.80",
      vCBS: "7.21",
      vNF: "1010.00",
    }),
    fechar("3"),
  ].join("\n");
}

export function amostraArredondamento(o: OpcoesAmostra = {}): string {
  // Base correta (801,43), mas vCBS 7,20 em vez de 7,21 (base × 0,9% = 7,21287)
  return [
    cabecalho(o, "4"),
    PROD,
    "    <imposto>",
    icmsComPisCofins(),
    ibsCbs({
      vBC: "801.43",
      pIBSUF: "0.1000",
      vIBSUF: "0.80",
      vIBS: "0.80",
      pCBS: "0.9000",
      vCBS: "7.20",
    }),
    "    </imposto>",
    "   </det>",
    totais({
      vBC: "801.43",
      vIBSUF: "0.80",
      vIBSMun: "0.00",
      vIBS: "0.80",
      vCBS: "7.20",
      vNF: "1010.00",
    }),
    fechar("4"),
  ].join("\n");
}

export function amostraSemGrupo(o: OpcoesAmostra = {}): string {
  return [
    cabecalho(o, "5"),
    PROD,
    "    <imposto>",
    icmsComPisCofins(),
    "    </imposto>",
    "   </det>",
    `   <total>
    <ICMSTot>
     <vBC>1010.00</vBC><vICMS>171.70</vICMS><vICMSDeson>0.00</vICMSDeson><vFCP>0.00</vFCP>
     <vBCST>0.00</vBCST><vST>0.00</vST><vFCPST>0.00</vFCPST><vFCPSTRet>0.00</vFCPSTRet>
     <vProd>1000.00</vProd><vFrete>50.00</vFrete><vSeg>20.00</vSeg><vDesc>100.00</vDesc><vII>0.00</vII>
     <vIPI>0.00</vIPI><vIPIDevol>0.00</vIPIDevol><vPIS>6.57</vPIS><vCOFINS>30.30</vCOFINS>
     <vOutro>40.00</vOutro><vNF>1010.00</vNF>
    </ICMSTot>
   </total>`,
    fechar("5"),
  ].join("\n");
}

export interface Amostra {
  id: string;
  nome: string;
  descricao: string;
  gerar: (o?: OpcoesAmostra) => string;
}

export const AMOSTRAS: Amostra[] = [
  {
    id: "correta",
    nome: "Nota correta (2026)",
    descricao: "Base composta pela lei, valores e totais fechando. Serve de referência.",
    gerar: amostraCorreta,
  },
  {
    id: "base-com-icms",
    nome: "ICMS dentro da base (autorizada pela SEFAZ)",
    descricao:
      "O ERP não excluiu o ICMS da base do IBS/CBS. A nota passa no autorizador — e é justamente por isso que precisa de auditoria.",
    gerar: amostraBaseComIcms,
  },
  {
    id: "cst-incompativel",
    nome: "CST × cClassTrib incompatível",
    descricao: "CST 000 com cClassTrib de alíquota reduzida — rejeição 1024.",
    gerar: amostraCstIncompativel,
  },
  {
    id: "arredondamento",
    nome: "Diferença de 1 centavo",
    descricao: "vCBS um centavo abaixo de base × alíquota: passa com tolerância, mas apura errado.",
    gerar: amostraArredondamento,
  },
  {
    id: "sem-grupo",
    nome: "Sem grupo IBSCBS em 2026",
    descricao: "Omissão de campo exigido pela LC 214/2025 sem rejeição (UB12-10 futura).",
    gerar: amostraSemGrupo,
  },
];
