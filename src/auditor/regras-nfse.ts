/**
 * REGRAS ESPECÍFICAS DA NFS-e (NT 009)
 *
 * A DPS não é uma NF-e com outro nome. O CST/cClassTrib mora em
 * `IBSCBS/valores/trib`, o `cIndOp` é obrigatório (Anexo VII) e a NBS é
 * exigida sempre que há IBS/CBS. Um ERP que adaptou o emissor de NF-e para
 * emitir DPS tipicamente erra exatamente aqui — e a Sefin Nacional rejeita
 * com códigos que o suporte não consegue traduzir sozinho.
 *
 * Regra de ouro desta família: a Sefin CALCULA o IBS/CBS na autorização.
 * Então o que o emissor precisa acertar é a CLASSIFICAÇÃO. Por isso os
 * achados abaixo são de presença e coerência, não de valor.
 *
 * Fontes: NT 009 (itens 2.16 e Anexo VII), E0322 (NBS × IBS/CBS),
 * E0855/E0850/E0854/E0901/E0958–E0961 (obrigatoriedade), E1235 (leiaute).
 */

import type { AchadoAuditoria, DocumentoAuditado, NfseExtras } from "./tipos";
import { CST_IBS_CBS, VERSAO_TABELAS } from "./tabelas";

const FONTE = `${VERSAO_TABELAS.leiaute} — NT 009 (NFS-e)`;

/**
 * CST que exigem o detalhamento (`ind_gIBSCBS = 1`). Os demais
 * (400, 410, 800, 811, 820) travam o grupo justamente porque não há
 * tributação a detalhar — informar o grupo neles também é erro.
 */
export const CST_EXIGE_DETALHAMENTO = new Set([
  "000",
  "010",
  "011",
  "200",
  "220",
  "221",
  "222",
  "510",
  "515",
  "550",
  "620",
  "810",
  "830",
]);

/** CST em que o grupo de detalhamento NÃO deve existir. */
export const CST_DISPENSA_DETALHAMENTO = new Set(["400", "410", "800", "811", "820"]);

/** Regimes do Simples na NFS-e (`regApIBSCBSSN`): 1, 2 ou 3. */
const REGIMES_SN_VALIDOS = new Set(["1", "2", "3"]);

function achado(
  a: Omit<AchadoAuditoria, "fonte"> & { fonte?: string },
): AchadoAuditoria {
  return { fonte: a.fonte ?? FONTE, ...a };
}

/**
 * Verificações de NFS-e. Devolve lista vazia para NF-e/CT-e — quem chama não
 * precisa saber a família.
 */
export function verificarNfse(doc: DocumentoAuditado): AchadoAuditoria[] {
  const extras = doc.nfse;
  if (!extras) return [];

  const achados: AchadoAuditoria[] = [];
  const item = doc.itens[0];
  const ibs = item?.ibs ?? null;
  const cst = ibs?.cst ?? null;
  const temGrupoIbs = ibs != null;

  /* ---------------------------------------------- 1. cIndOp obrigatório */

  if (!extras.cIndOp) {
    achados.push(
      achado({
        id: "NFSE-CINDOP-AUSENTE",
        severidade: "erro",
        categoria: "presenca",
        titulo: "cIndOp ausente na DPS",
        caminho: "infDPS/cIndOp",
        linha: null,
        encontrado: null,
        esperado: "Código de operação do Anexo VII (ex.: 100301)",
        explicacao:
          "A NT 009 tornou o `cIndOp` obrigatório: é ele que diz à Sefin Nacional qual operação está sendo tributada. Sem o código a DPS não é autorizada.",
        correcao:
          "Parametrizar o ERP para gravar `cIndOp` conforme o Anexo VII da NT 009, por tipo de serviço.",
        suporte:
          "Confirme com o cliente o código de operação usado; se o ERP não tiver o campo, é lacuna de implementação da reforma.",
        regra: "NT 009, Anexo VII",
        rejeicao: "E0855",
      }),
    );
  } else if (!/^\d{6}$/.test(extras.cIndOp)) {
    achados.push(
      achado({
        id: "NFSE-CINDOP-FORMATO",
        severidade: "erro",
        categoria: "estrutura",
        titulo: "cIndOp fora do formato de 6 dígitos",
        caminho: "infDPS/cIndOp",
        linha: null,
        encontrado: extras.cIndOp,
        esperado: "6 dígitos (Anexo VII da NT 009)",
        explicacao:
          "O código de operação é composto por 6 dígitos. Valor com tamanho diferente é rejeitado na validação de leiaute.",
        correcao: "Revisar a máscara/formatação do campo no ERP.",
        suporte: "Peça um exemplo de DPS autorizada do mesmo cliente para comparar o padrão.",
        regra: "NT 009, Anexo VII",
        rejeicao: "E1235",
      }),
    );
  }

  /* ------------------------------------- 2. NBS obrigatória com IBS/CBS */

  if (temGrupoIbs && !extras.nbs) {
    achados.push(
      achado({
        id: "NFSE-NBS-AUSENTE",
        severidade: "erro",
        categoria: "presenca",
        titulo: "NBS ausente com IBS/CBS informado",
        caminho: "infDPS/serv/cServ/cNBS",
        linha: ibs?.linha ?? null,
        encontrado: null,
        esperado: "Código NBS do serviço (9 dígitos)",
        explicacao:
          "Quando a DPS traz o grupo IBS/CBS, a NBS passa a ser obrigatória (E0322). É ela que liga o serviço à tributação de referência.",
        correcao:
          "Incluir a NBS no cadastro do serviço e emitir `cNBS` sempre que o grupo IBS/CBS estiver presente.",
        suporte:
          "Serviço sem NBS cadastrada é causa comum; confirme o código com o responsável fiscal do cliente.",
        regra: "NT 009, item 2.16",
        rejeicao: "E0322",
      }),
    );
  }

  /* ------------------------------- 3. ind_gIBSCBS × CST (o erro clássico) */

  const ind = extras.indGIbsCbs;
  const detalhamentoDeclarado = ind === "1";
  const detalhamentoProibido = ind === "0";

  // 3a. CST exige detalhamento, mas a DPS declara que não deve ir.
  if (cst && CST_EXIGE_DETALHAMENTO.has(cst) && detalhamentoProibido) {
    achados.push(
      achado({
        id: "NFSE-IND-NAO-DETALHA",
        severidade: "erro",
        categoria: "classificacao",
        titulo: `CST ${cst} exige detalhamento, mas ind_gIBSCBS = 0`,
        caminho: "infDPS/IBSCBS/@ind_gIBSCBS",
        linha: ibs?.linha ?? null,
        encontrado: `ind_gIBSCBS = 0 com CST ${cst}`,
        esperado: "ind_gIBSCBS = 1",
        explicacao:
          `O CST ${cst} (${CST_IBS_CBS[cst]?.nome ?? "tributação"}) tem IBS/CBS a calcular. Declarar ` +
          "`ind_gIBSCBS = 0` manda a Sefin não destacar nada — o serviço sai sem tributo.",
        correcao:
          "Corrigir a regra que define `ind_gIBSCBS` no ERP: deve derivar do CST, não ser fixa em 0.",
        suporte:
          "Compare com uma DPS do mesmo CST que foi autorizada; o campo deve vir 1.",
        regra: "NT 009, item 2.16",
        rejeicao: "E0901",
      }),
    );
  }

  // 3b. CST dispensa detalhamento, mas a DPS manda detalhar.
  if (cst && CST_DISPENSA_DETALHAMENTO.has(cst) && detalhamentoDeclarado) {
    achados.push(
      achado({
        id: "NFSE-IND-DETALHA-INDEVIDO",
        severidade: "erro",
        categoria: "classificacao",
        titulo: `CST ${cst} não deve ser detalhado, mas ind_gIBSCBS = 1`,
        caminho: "infDPS/IBSCBS/@ind_gIBSCBS",
        linha: ibs?.linha ?? null,
        encontrado: `ind_gIBSCBS = 1 com CST ${cst}`,
        esperado: "ind_gIBSCBS = 0",
        explicacao:
          `O CST ${cst} (${CST_IBS_CBS[cst]?.nome ?? "não tributado"}) existe justamente para o caso em que ` +
          "não há detalhamento a informar. Mandar o grupo detalhado gera inconsistência.",
        correcao: "Derivar `ind_gIBSCBS` do CST no motor de emissão.",
        suporte: "Se o serviço é mesmo não tributado, o grupo detalhado não deve ir.",
        regra: "NT 009, item 2.16",
        rejeicao: "E0901",
      }),
    );
  }

  // 3c. Declarou detalhamento, mas o grupo de cálculo não veio.
  if (detalhamentoDeclarado && temGrupoIbs && !ibs?.temCalculo) {
    achados.push(
      achado({
        id: "NFSE-DETALHE-SEM-GRUPO",
        severidade: "erro",
        categoria: "presenca",
        titulo: "ind_gIBSCBS = 1 sem o grupo de cálculo gIBSCBS",
        caminho: "infDPS/IBSCBS/valores/trib/gIBSCBS",
        linha: ibs?.linha ?? null,
        encontrado: null,
        esperado: "Grupo gIBSCBS com base e alíquotas",
        explicacao:
          "Declarar que há detalhamento e não enviar o grupo deixa a Sefin sem os campos que ela precisa para calcular.",
        correcao: "Garantir que o emissor preencha o grupo sempre que `ind_gIBSCBS = 1`.",
        suporte: "Confira se o XML saiu completo do ERP ou se foi editado depois.",
        regra: "NT 009, item 2.16",
        rejeicao: "E0958",
      }),
    );
  }

  /* ---------------------------------------- 4. CST × cClassTrib (1024) */

  if (cst && ibs?.cClassTrib && ibs.cClassTrib.length === 6) {
    const prefixo = ibs.cClassTrib.slice(0, 3);
    if (prefixo !== cst && CST_IBS_CBS[cst] != null) {
      achados.push(
        achado({
          id: "NFSE-CST-CCLASSTRIB",
          severidade: "erro",
          categoria: "classificacao",
          titulo: `CST ${cst} não corresponde ao cClassTrib ${ibs.cClassTrib}`,
          caminho: "infDPS/IBSCBS/valores/trib/cClassTrib",
          linha: ibs.linha,
          encontrado: `cClassTrib ${ibs.cClassTrib} (prefixo ${prefixo})`,
          esperado: `cClassTrib começando por ${cst}`,
          explicacao:
            "Os três primeiros dígitos do cClassTrib repetem o CST. Quando divergem, a classificação está inconsistente — é a rejeição 1024 do padrão NF-e, aplicada à DPS.",
          correcao:
            "Corrigir o de-para CST → cClassTrib. A escolha do código deve vir do cadastro do serviço, não de valor fixo.",
          suporte: "Peça ao cliente a classificação tributária usada no cadastro do serviço.",
          regra: "NT 009 + IT 2025.002 (tabela cClassTrib)",
          rejeicao: "1024",
        }),
      );
    }
  }

  /* ------------------------------------------ 5. Simples: regime do SN */

  if (extras.regApIBSCBSSN != null && !REGIMES_SN_VALIDOS.has(extras.regApIBSCBSSN)) {
    achados.push(
      achado({
        id: "NFSE-REGIME-SN",
        severidade: "erro",
        categoria: "cadastro",
        titulo: "regApIBSCBSSN fora dos valores 1, 2 ou 3",
        caminho: "infDPS/prest/regTrib/regApIBSCBSSN",
        linha: null,
        encontrado: extras.regApIBSCBSSN,
        esperado: "1, 2 ou 3",
        explicacao:
          "A NT 009 criou o campo para o Simples declarar como apura o IBS/CBS. Valor fora do domínio é rejeitado no leiaute.",
        correcao: "Ajustar o domínio do campo no cadastro do emitente.",
        suporte: "Confirmar com o contador do cliente o regime de apuração.",
        regra: "NT 009 (regApIBSCBSSN)",
        rejeicao: "E1235",
      }),
    );
  }

  return achados;
}

/** Resumo em uma linha para exibir no painel (usado nos testes e na tela). */
export function resumoNfse(extras: NfseExtras | undefined): string {
  if (!extras) return "Documento não é NFS-e.";
  const partes = [
    extras.cIndOp ? `cIndOp ${extras.cIndOp}` : "sem cIndOp",
    extras.nbs ? `NBS ${extras.nbs}` : "sem NBS",
    extras.indGIbsCbs != null ? `ind_gIBSCBS ${extras.indGIbsCbs}` : "sem ind_gIBSCBS",
  ];
  return partes.join(" · ");
}
