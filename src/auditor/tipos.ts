/**
 * TIPOS DO AUDITOR DE XML FISCAL
 *
 * O relatório é a saída que a equipe de suporte lê. Ele precisa responder, na
 * ordem em que o suporte pergunta:
 *   1. Qual é o documento? (chave, emitente, data, modelo)
 *   2. O que está errado? (achado com severidade, regra e linha)
 *   3. Quanto custa o erro? (diferença em R$ e tributo afetado)
 *   4. Como corrigir? (campo do ERP, ação e conferência)
 */

import type { Money } from "@/lib/money";
import type { DiagnosticoPadrao } from "./padroes";

export type SeveridadeAchado = "erro" | "risco" | "alerta" | "info";

export type CategoriaAchado =
  | "estrutura"
  | "cadastro"
  | "presenca"
  | "classificacao"
  | "calculo"
  | "base"
  | "totalizacao"
  | "configuracao";

export interface AchadoAuditoria {
  /** Identificador estável, ex.: `IBS-UB35-10`. */
  id: string;
  severidade: SeveridadeAchado;
  categoria: CategoriaAchado;
  titulo: string;
  /** Caminho no XML, ex.: `det[2]/imposto/IBSCBS/gIBSCBS/gIBSUF/vIBSUF`. */
  caminho: string;
  linha: number | null;
  encontrado: string | null;
  esperado: string | null;
  /** Diferença em centavos, quando o achado é financeiro. */
  diferencaCentavos?: Money;
  explicacao: string;
  correcao: string;
  /** Roteiro objetivo para o suporte responder ao cliente. */
  suporte: string;
  /** Regra de validação oficial, quando existe (`UB35-10`). */
  regra: string | null;
  /** Código de rejeição associado, quando conhecido (`1041`). */
  rejeicao: string | null;
  fonte: string;
  /** Item da nota a que o achado se refere, quando aplicável. */
  nItem?: number;
}

/* ------------------------------------------------------------- extração */

export interface BlocoIcms {
  grupo: string | null; // ICMS00, ICMSSN102, ...
  cst: string | null;
  csosn: string | null;
  vBC: string | null;
  pICMS: string | null;
  vICMS: string | null;
  pRedBC: string | null;
  vICMSDeson: string | null;
  vBCST: string | null;
  pICMSST: string | null;
  vICMSST: string | null;
  pFCP: string | null;
  vFCP: string | null;
  vBCFCPST: string | null;
  pFCPST: string | null;
  vFCPST: string | null;
  qBCMono: string | null;
  vICMSMono: string | null;
  vICMSMonoRet: string | null;
  vICMSMonoReten: string | null;
  vBCUFDest: string | null;
  pICMSUFDest: string | null;
  pICMSInter: string | null;
  pICMSInterPart: string | null;
  vICMSUFDest: string | null;
  vICMSUFRemet: string | null;
  vFCPUFDest: string | null;
  linha: number | null;
}

export interface BlocoPisCofins {
  grupo: string | null;
  cst: string | null;
  vBC: string | null;
  aliq: string | null;
  valor: string | null;
  valorST: string | null;
  /** Indicador do XML: 1 = valor ST compõe o total da NF-e. */
  somaST?: string | null;
  linha: number | null;
}

export interface BlocoIpi {
  grupo: string | null;
  cst: string | null;
  vBC: string | null;
  pIPI: string | null;
  vIPI: string | null;
  linha: number | null;
}

export interface BlocoReducao {
  pRedAliq: string | null;
  pAliqEfet: string | null;
  linha: number | null;
}

export interface BlocoDifDevolucao {
  vDif: string | null;
  vDevTrib: string | null;
}

export interface BlocoIbsCbs {
  linha: number | null;
  /** Texto bruto da tag CST do IBS/CBS. */
  cst: string | null;
  cClassTrib: string | null;
  /** gIBSCBS presente? (grupo de cálculo) */
  temCalculo: boolean;
  gLinha: number | null;
  vBC: string | null;
  vBCLinha: number | null;
  // gIBSUF
  pIBSUF: string | null;
  vIBSUF: string | null;
  dif: BlocoDifDevolucao;
  gRedUF: BlocoReducao | null;
  // gIBSMun
  pIBSMun: string | null;
  vIBSMun: string | null;
  gRedMun: BlocoReducao | null;
  // vIBS agregado
  vIBS: string | null;
  // gCBS
  pCBS: string | null;
  vCBS: string | null;
  gRedCBS: BlocoReducao | null;
  // crédito presumido
  vCredPres: string | null;
  // Imposto Seletivo
  temIS: boolean;
  cstIS: string | null;
  cClassTribIS: string | null;
  vBCIS: string | null;
  pIS: string | null;
  vIS: string | null;
  // tributação regular (substituição/diferimento com gTribRegular)
  temTribRegular: boolean;
}

export interface ItemAuditado {
  nItem: number;
  /** Linha da tag `<det>`. */
  linha: number;
  cProd: string | null;
  xProd: string | null;
  NCM: string | null;
  CFOP: string | null;
  qCom: string | null;
  vUnCom: string | null;
  vProd: string | null;
  vDesc: string | null;
  vFrete: string | null;
  vSeg: string | null;
  vOutro: string | null;
  indTot: string | null;
  icms: BlocoIcms | null;
  pis: BlocoPisCofins | null;
  cofins: BlocoPisCofins | null;
  ipi: BlocoIpi | null;
  vII: string | null;
  vServ: string | null;
  vISSQN: string | null;
  ibs: BlocoIbsCbs | null;
}

export interface TotaisIbsCbs {
  linha: number | null;
  vBCIBSCBS: string | null;
  vIBSUF: string | null;
  vIBSMun: string | null;
  vIBS: string | null;
  vCBS: string | null;
  vIS: string | null;
  vIBSCBSMono: string | null;
  vCBSMono: string | null;
  vNFTot: string | null;
}

export interface TotaisAuditados {
  linha: number | null;
  vBC: string | null;
  vICMS: string | null;
  vICMSDeson: string | null;
  vFCP: string | null;
  vBCST: string | null;
  vST: string | null;
  vFCPST: string | null;
  vProd: string | null;
  vFrete: string | null;
  vSeg: string | null;
  vOutro: string | null;
  vDesc: string | null;
  vII: string | null;
  vIPI: string | null;
  vPIS: string | null;
  vCOFINS: string | null;
  vNF: string | null;
  vTotTrib: string | null;
  ibs: TotaisIbsCbs | null;
}

export interface DocumentoAuditado {
  tipo: "nfe" | "nfce" | "desconhecido";
  modelo: string | null;
  versao: string | null;
  chave: string | null;
  chaveValida: boolean | null;
  dhEmi: string | null;
  anoEmissao: number | null;
  finNFe: string | null;
  tpAmb: string | null;
  tpNF: string | null;
  indFinal: string | null;
  indPres: string | null;
  refNFeCabecalho: string | null;
  emit: {
    cnpj: string | null;
    cpf: string | null;
    nome: string | null;
    crt: string | null;
    uf: string | null;
  };
  dest: {
    documento: string | null;
    nome: string | null;
    uf: string | null;
    indIEDest: string | null;
  };
  itens: ItemAuditado[];
  totais: TotaisAuditados;
  /**
   * Campos próprios da NFS-e (NT 009). Opcionais porque NF-e e CT-e não os têm.
   * O suporte procura por eles quando a prefeitura rejeita a DPS.
   */
  nfse?: NfseExtras;
}

/* -------------------------------------------------------- recálculo/relatório */

export interface ParcelaBase {
  rotulo: string;
  tag: string;
  sinal: 1 | -1;
  valor: Money;
}

export interface TributoRecalculado {
  nome: "IBS UF" | "IBS Mun" | "CBS";
  /** Alíquota nominal gravada no XML (pIBSUF/pIBSMun/pCBS). */
  aliquotaXml: string | null;
  /** Alíquota efetiva usada no cálculo (pAliqEfet quando há gRed). */
  aliquotaEfetiva: string | null;
  viaReducao: boolean;
  valorXml: Money | null;
  /**
   * Referência aritmética: base **do XML** × alíquota efetiva. Não garante
   * rejeição: a validação real depende do modelo, versão, ambiente e vigência.
   */
  esperadoSefaz: Money | null;
  /**
   * Referência do laboratório: base recomposta conforme a regra/modelo
   * implementado × alíquota efetiva. Divergência exige revisão fiscal.
   */
  recalculadoLegal: Money | null;
  /** esperadoSefaz − valorXml. */
  diferencaSefaz: Money | null;
  /** recalculadoLegal − valorXml. */
  diferencaLegal: Money | null;
}

export interface ItemRecalculado {
  nItem: number;
  linha: number;
  xProd: string | null;
  cfop: string | null;
  cstIbs: string | null;
  cClassTrib: string | null;
  /** vBC como veio no XML. */
  baseXml: Money | null;
  /** vBC recalculado pela composição legal (UB16-10 / art. 12). */
  baseRecalculada: Money | null;
  /** Diferença recalculado − XML. Positivo = ERP informou base menor. */
  diferencaBase: Money | null;
  /** Impacto estimado do erro de base na soma dos tributos do item. */
  impactoBase: Money | null;
  parcelas: ParcelaBase[];
  tributos: TributoRecalculado[];
  /** Motivo pelo qual o recálculo não foi feito (ex.: alíquota pendente). */
  bloqueio: string | null;
}

/**
 * Dados da DPS que não existem nas outras famílias e que geram rejeição na
 * Sefin Nacional quando faltam ou estão incoerentes (NT 009).
 */
export interface NfseExtras {
  /** `cIndOp` — código de operação do Anexo VII. Obrigatório. */
  cIndOp: string | null;
  /** `cTribNac` — código de tributação nacional do serviço. */
  cTribNac: string | null;
  /** NBS (Nomenclatura Brasileira de Serviços). Obrigatória quando há IBS/CBS. */
  nbs: string | null;
  /** `ind_gIBSCBS`: 0 = sem detalhamento (CST 400/410/800/811/820), 1 = com. */
  indGIbsCbs: string | null;
  /** `ind_gTribRegular`: declaração de tributação regular. */
  indGTribRegular: string | null;
  /** Regime do Simples na NFS-e (`regApIBSCBSSN`): 1, 2 ou 3. */
  regApIBSCBSSN: string | null;
  /** Há bloco de ajuste da base (`gIBSCBSAjuste`). */
  temAjusteBase: boolean;
  /** `vCalcAjusteBCIBSCBS` — ajustes/reembolsos que não integram a base. */
  vCalcAjusteBCIBSCBS: string | null;
  /** `vCalcAjusteBCLocImoveis` — ajuste específico de locação de imóveis. */
  vCalcAjusteBCLocImoveis: string | null;
  /** Ajuste de base de comércio exterior; pode ser positivo ou negativo. */
  vAjusteBCIBSCBSComExt: string | null;
}

export interface ResumoAuditoria {
  erros: number;
  riscos: number;
  alertas: number;
  infos: number;
  /** Soma das diferenças absolutas de tributos apuradas. */
  divergenciaTributaria: Money;
  /** Frase de uma linha para a tela e para o ticket. */
  veredito: string;
}

export interface RelatorioAuditoria {
  versaoTabelas: string;
  geradoEm: string;
  documento: DocumentoAuditado;
  achados: AchadoAuditoria[];
  itens: ItemRecalculado[];
  resumo: ResumoAuditoria;
  /** Diagnóstico por padrão de defeito conhecido (catálogo do suporte). */
  diagnosticos: DiagnosticoPadrao[];
  /** Linhas do XML, para a tela de contexto. */
  linhas: string[];
}
