/**
 * CATÁLOGO DE PADRÕES DE DEFEITO — o conhecimento operacional do suporte
 *
 * ============================================================================
 * POR QUE UM CATÁLOGO, E NÃO SÓ UM LISTA DE ACHADOS
 * ============================================================================
 * Um achado diz "a base está errada neste item". Isso responde "o que". A
 * equipe de suporte precisa de "por quê e de quem é a culpa" — para abrir o
 * chamado no time certo sem gastar duas horas de investigação.
 *
 * Cada padrão liga um conjunto de sinais (achados + contexto do documento) a:
 *   - uma causa provável no ERP;
 *   - um responsável técnico (motor fiscal, cadastro, emissor, configuração);
 *   - passos de confirmação;
 *   - a correção, e
 *   - um ticket pronto para abrir.
 *
 * O casamento é por sinal: o padrão dispara quando TODOS os sinais obrigatórios
 * estão presentes. Padrões não são exclusivos — o mesmo laudo pode conter
 * "ICMS na base" e "guia fiscal desatualizada" ao mesmo tempo, e ambos os
 * tickets são legítimos.
 *
 * Regra editorial: nenhum padrão afirma causa que não esteja sustentada pelos
 * campos do XML. Quando os sinais não fecham um padrão catalogado, a auditoria
 * diz "não reconhecido" em vez de inventar diagnóstico — mesmo princípio do
 * domínio fiscal.
 */

import type { AchadoAuditoria, DocumentoAuditado, ItemRecalculado } from "./tipos";
import { formatar } from "@/lib/money";

export type ResponsavelTecnico =
  "motor_fiscal" | "cadastro_produto" | "emissor_xml" | "configuracao_erp" | "processo_suporte";

export const RESPONSAVEL_ROTULO: Record<ResponsavelTecnico, string> = {
  motor_fiscal: "Motor de cálculo fiscal",
  cadastro_produto: "Cadastro de produto/serviço",
  emissor_xml: "Emissor de XML",
  configuracao_erp: "Parametrização do ERP",
  processo_suporte: "Processo de atendimento",
};

export interface EvidenciaPadrao {
  rotulo: string;
  valor: string;
}

export interface PadraoDefeito {
  /** Identificador estável, ex.: `PD-BASE-ICMS`. */
  id: string;
  nome: string;
  /** Explicação em uma frase para o suporte entender o padrão. */
  resumo: string;
  /** Gravidade operacional: quantos clientes tendem a ser afetados. */
  alcance: "nota_isolada" | "lote" | "todos_os_clientes";
  responsavel: ResponsavelTecnico;
  causaProvavel: string;
  /** Sinais obrigatórios: IDs de achado OU descritores de contexto. */
  sinais: {
    /** IDs de achado que precisam existir (prefixo aceito com `*`). */
    achados: string[];
    /** Condições de contexto avaliadas sobre o documento/recálculo. */
    contexto?: (ctx: ContextoDiagnostico) => boolean;
  };
  passosConfirmacao: string[];
  correcao: string;
  ticket: {
    titulo: string;
    corpo: (ctx: ContextoDiagnostico, evidencias: EvidenciaPadrao[]) => string;
  };
}

export interface ContextoDiagnostico {
  documento: DocumentoAuditado;
  itens: ItemRecalculado[];
  achados: AchadoAuditoria[];
}

function temAchado(ctx: ContextoDiagnostico, prefixo: string): AchadoAuditoria[] {
  return ctx.achados.filter((a) =>
    prefixo.endsWith("*") ? a.id.startsWith(prefixo.slice(0, -1)) : a.id === prefixo,
  );
}

function reais(v: bigint): string {
  return `R$ ${formatar(v)}`;
}

function itensComDiferencaBase(ctx: ContextoDiagnostico): ItemRecalculado[] {
  return ctx.itens.filter(
    (i) => i.diferencaBase != null && (i.diferencaBase > 1n || i.diferencaBase < -1n),
  );
}

/** Soma dos impactos de base nos itens afetados. */
function impactoBaseTotal(itens: ItemRecalculado[]): bigint {
  return itens.reduce<bigint>((acc, i) => acc + (i.impactoBase ?? 0n), 0n);
}

export const PADROES: PadraoDefeito[] = [
  /* ---------------------------------------------------- base do IBS/CBS */
  {
    id: "PD-BASE-ICMS",
    nome: "ICMS dentro da base do IBS/CBS",
    resumo:
      "O ERP montou a base do IBS/CBS reaproveitando a rotina do ICMS, que é 'por dentro'. De 2026 a 2032 o ICMS destacado sai da base (art. 12, § 2º, V).",
    alcance: "todos_os_clientes",
    responsavel: "motor_fiscal",
    causaProvavel:
      "A rotina que monta o gIBSCBS provavelmente usa a mesma base do ICMS (vBC do grupo ICMS) em vez de recompor pela fórmula do art. 12. É o defeito mais comum de quem adaptou o emissor para a reforma.",
    sinais: {
      // A NFS-e tem fórmula própria (NT 009): a base deduz vISSQN, vPIS e vCOFINS
      // até 2026 — esquecer essas deduções produz o mesmo base inflada.
      achados: ["BASE-UB16-10*", "BASE-NFSE-009*"],
      contexto: (ctx) => itensComDiferencaBase(ctx).some((i) => i.diferencaBase! < 0n),
    },
    passosConfirmacao: [
      "Abrir a aba de recálculo do item e somar as parcelas: o ICMS aparece excluído?",
      "Comparar o vBC do gIBSCBS com o vBC do grupo ICMS: se forem idênticos, a suspeita está confirmada.",
      "Repetir em uma segunda nota do mesmo cliente, de data diferente, para separar defeito de cadastro do de motor.",
    ],
    correcao:
      "Corrigir a função que monta a base do IBS/CBS no motor fiscal para partir de vProd + vFrete + vSeg + vOutro + vII − vDesc − ICMS (vICMS, vICMSST, vFCP, vFCPST, vICMSMono, vICMSUFDest, vFCPUFDest) − PIS − COFINS − ISSQN. Nunca reutilizar a base do ICMS.",
    ticket: {
      titulo: "Base do IBS/CBS inclui ICMS — motor fiscal",
      corpo: (ctx, ev) =>
        [
          "**Defeito:** a base de cálculo do IBS/CBS está sendo composta com o ICMS incluído.",
          "",
          "**Por que importa:** o laboratório encontrou diferença entre a base do XML e a composição de referência. A NT 2026.008 v1.02 lista UB16-10 como regra removida para NF-e/NFC-e; este diagnóstico não prevê a decisão do autorizador nem substitui a validação por modelo e vigência.",
          "",
          "**Fundamento:** LC 214/2025, art. 12, § 2º, V — de 2026 a 2032 o ICMS não integra a base do IBS/CBS.",
          "",
          "**Evidências:**",
          ...ev.map((e) => `- ${e.rotulo}: ${e.valor}`),
          "",
          "**Correção esperada:** recompor a base no motor fiscal pela fórmula do art. 12, sem reaproveitar a base do ICMS.",
          "",
          `**Documento:** chave ${ctx.documento.chave ?? "—"}, emissão ${ctx.documento.dhEmi ?? "—"}.`,
        ].join("\n"),
    },
  },
  {
    id: "PD-BASE-MAIOR",
    nome: "Base maior que a lei (componente não previsto na fórmula)",
    resumo:
      "O ERP gravou base maior que a composição legal sem ser o caso clássico do ICMS. Pode ser ICMS-ST, FCP, ISS ou desconto não excluído.",
    alcance: "lote",
    responsavel: "motor_fiscal",
    causaProvavel:
      "A fórmula do ERP soma um componente que a lei não admite (ex.: IPI, ICMS-ST, FCP) ou deixou de excluir o desconto incondicional. A composição precisa ser conferida parcela a parcela no laudo.",
    sinais: {
      achados: ["BASE-UB16-10*", "BASE-NFSE-009*"],
      contexto: (ctx) => itensComDiferencaBase(ctx).some((i) => i.diferencaBase! > 0n),
    },
    passosConfirmacao: [
      "Conferir na decomposição quais parcelas o XML tem que a fórmula legal exclui.",
      "Verificar se o item tem IPI: o IPI NUNCA integra a base do IBS/CBS (art. 12, § 2º, II).",
      "Verificar se o desconto é incondicional (consta do documento e não depende de evento posterior).",
    ],
    correcao:
      "Revisar a fórmula de composição no motor fiscal, conferindo parcela por parcela contra a lista da UB16-10. IPI não entra; desconto incondicional sai; ICMS-ST e FCP saem.",
    ticket: {
      titulo: "Base do IBS/CBS com componente indevido — motor fiscal",
      corpo: (_ctx, ev) =>
        [
          "**Defeito:** a base do IBS/CBS está maior do que a composição do art. 12 da LC 214/2025.",
          "",
          "**Evidências:**",
          ...ev.map((e) => `- ${e.rotulo}: ${e.valor}`),
          "",
          "**Correção esperada:** revisar a fórmula parcela a parcela (UB16-10). Lembrar que IPI não integra a base e que ICMS-ST/FCP integram as exclusões.",
        ].join("\n"),
    },
  },

  /* ----------------------------------------------------- classificação */
  {
    id: "PD-CST-ISCMS",
    nome: "CST de ICMS usado no lugar do CST de IBS/CBS",
    resumo: "O campo CST do grupo IBSCBS contém um código que não existe na tabela de IBS/CBS.",
    alcance: "todos_os_clientes",
    responsavel: "cadastro_produto",
    causaProvavel:
      "O ERP tem um único campo de CST no cadastro do produto e grava o código de ICMS (00, 40, 60, 102...) também no grupo IBSCBS. São tabelas distintas: IBS/CBS usa 000, 200, 410...",
    sinais: { achados: ["CLASSIF-CST-INEXISTENTE*"] },
    passosConfirmacao: [
      "Abrir o cadastro do produto e verificar se existe campo separado para CST de IBS/CBS.",
      "Confirmar que o valor gravado no XML não existe entre os 18 CST oficiais de IBS/CBS.",
    ],
    correcao:
      "Criar/parametrizar campo próprio de CST de IBS/CBS no cadastro fiscal do produto e mapear os regimes: 000 (integral), 200 (reduzido), 400 (isenção), 410 (imunidade/exportação), 620 (monofásico).",
    ticket: {
      titulo: "CST de ICMS gravado no grupo IBSCBS — cadastro de produto",
      corpo: (_ctx, ev) =>
        [
          "**Defeito:** o grupo IBSCBS/CST recebeu um código da tabela de ICMS, que não existe na tabela de IBS/CBS.",
          "",
          "**Evidências:**",
          ...ev.map((e) => `- ${e.rotulo}: ${e.valor}`),
          "",
          "**Correção esperada:** campo separado no cadastro fiscal do produto, com a tabela de CST de IBS/CBS (IT 2025.002).",
        ].join("\n"),
    },
  },
  {
    id: "PD-CST-X-CCLASSTRIB",
    nome: "CST incompatível com cClassTrib (rejeição 1024)",
    resumo:
      "O par CST + cClassTrib é inválido: os 3 primeiros dígitos do cClassTrib não são o CST informado.",
    alcance: "lote",
    responsavel: "cadastro_produto",
    causaProvavel:
      "O cadastro do produto tem o cClassTrib de redução (ex.: 200034) com o CST genérico 000, ou o inverso. Os dois códigos pertencem ao mesmo enquadramento e precisam ser alterados juntos.",
    sinais: { achados: ["CLASSIF-CST-X-CCLASSTRIB*"] },
    passosConfirmacao: [
      "Identificar no laudo qual dos dois campos está errado: o CST ou o cClassTrib.",
      "Conferir na tabela oficial (IT 2025.002) a qual CST o cClassTrib informado pertence.",
    ],
    correcao:
      "Alinhar o par no cadastro: cClassTrib 200xxx exige CST 200; cClassTrib 410xxx exige CST 410. Corrigir em massa os produtos que compartilham o mesmo cClassTrib.",
    ticket: {
      titulo: "CST × cClassTrib incompatível — cadastro fiscal",
      corpo: (_ctx, ev) =>
        [
          "**Defeito:** combinação de CST e cClassTrib rejeitada (rejeição 1024).",
          "",
          "**Evidências:**",
          ...ev.map((e) => `- ${e.rotulo}: ${e.valor}`),
          "",
          "**Correção esperada:** alinhar o par no cadastro — o cClassTrib pertence ao CST dos seus 3 primeiros dígitos.",
        ].join("\n"),
    },
  },
  {
    id: "PD-REDUCAO-SEM-GRED",
    nome: "Benefício cadastrado sem o grupo de redução",
    resumo:
      "O cClassTrib indica redução de alíquota, mas a nota não traz o grupo gRed/pAliqEfet — o imposto sai pela alíquota cheia.",
    alcance: "lote",
    responsavel: "motor_fiscal",
    causaProvavel:
      "O cadastro do produto recebeu o cClassTrib de benefício, mas o motor de cálculo não foi parametrizado para emitir o grupo de redução e a alíquota efetiva.",
    sinais: { achados: ["CLASSIF-SEM-GRED*"] },
    passosConfirmacao: [
      "Conferir no cadastro qual benefício está associado ao cClassTrib.",
      "Verificar se o motor tem parâmetro de pRedAliq/pAliqEfet para esse cClassTrib.",
    ],
    correcao:
      "Parametrizar o grupo gRed (pRedAliq + pAliqEfet) para o cClassTrib no motor e refazer as notas com imposto a maior — o cliente paga tributo acima do devido.",
    ticket: {
      titulo: "cClassTrib com redução sem gRed — motor fiscal",
      corpo: (_ctx, ev) =>
        [
          "**Defeito:** cClassTrib de alíquota reduzida sem o grupo de redução e sem alíquota efetiva.",
          "",
          "**Evidências:**",
          ...ev.map((e) => `- ${e.rotulo}: ${e.valor}`),
          "",
          "**Correção esperada:** emitir gRed com pRedAliq/pAliqEfet quando o cClassTrib exigir.",
        ].join("\n"),
    },
  },

  /* -------------------------------------------------------- alíquotas */
  {
    id: "PD-ALIQ-ANO",
    nome: "Alíquotas de outro ano (tabela fiscal desatualizada)",
    resumo: "A alíquota de IBS/CBS no XML não é a vigente no ano de emissão.",
    alcance: "todos_os_clientes",
    responsavel: "configuracao_erp",
    causaProvavel:
      "A tabela de alíquotas do ERP está com valores de outro período (ou fixa em código). Em 2026 valem IBS UF 0,1% / CBS 0,9%; em 2027–2028, 0,05% + 0,05% de IBS.",
    sinais: { achados: ["ALIQ-UB18-10*", "ALIQ-UB37-10*", "ALIQ-UB56-10*"] },
    passosConfirmacao: [
      "Comparar a alíquota do XML com a vigente para o ano de emissão da nota.",
      "Verificar se a alíquota está hardcoded no emissor ou em tabela parametrizável.",
    ],
    correcao:
      "Parametrizar as alíquotas por vigência (data inicial/final) e nunca em código. Reemitir as notas com alíquota errada conforme orientação fiscal.",
    ticket: {
      titulo: "Alíquota de IBS/CBS de período incorreto — parametrização",
      corpo: (ctx, ev) =>
        [
          "**Defeito:** alíquota de IBS/CBS diferente da vigente no ano de emissão.",
          "",
          `**Ano de emissão da nota:** ${ctx.documento.anoEmissao ?? "—"}.`,
          "",
          "**Evidências:**",
          ...ev.map((e) => `- ${e.rotulo}: ${e.valor}`),
          "",
          "**Correção esperada:** tabela de alíquotas com vigência por data, atualizada por lei/resolução.",
        ].join("\n"),
    },
  },

  /* ---------------------------------------------------------- cálculo */
  {
    id: "PD-ARREDONDAMENTO",
    nome: "Critério de arredondamento diferente do autorizador",
    resumo:
      "O valor do tributo difere de base × alíquota em 1 centavo — sintoma de half-up × half-even × truncamento.",
    alcance: "todos_os_clientes",
    responsavel: "motor_fiscal",
    causaProvavel:
      "O motor pode arredondar em ponto diferente (por item ou total, ou usar critério bancário) da referência adotada. O achado sinaliza diferença de cálculo; a tolerância de validação deve ser verificada para a regra, versão e modelo aplicáveis.",
    sinais: { achados: ["ARRED-*"] },
    passosConfirmacao: [
      "Verificar se a diferença é exatamente 1 centavo (indício de arredondamento, não de alíquota).",
      "Testar base × alíquota em precisão cheia e comparar com o arredondamento do XML.",
    ],
    correcao:
      "Padronizar o arredondamento do motor com o critério da calculadora oficial da Receita (arredondamento em precisão intermediária cheia, um único arredondamento no fim).",
    ticket: {
      titulo: "Arredondamento de IBS/CBS divergente — motor fiscal",
      corpo: (_ctx, ev) =>
        [
          "**Defeito:** diferença de exatamente 1 centavo entre o valor e base × alíquota.",
          "",
          "**Evidências:**",
          ...ev.map((e) => `- ${e.rotulo}: ${e.valor}`),
          "",
          "**Correção esperada:** padronizar critério de arredondamento com a calculadora oficial.",
        ].join("\n"),
    },
  },
  {
    id: "PD-TOTALIZACAO",
    nome: "Totalizador do XML divergente dos itens",
    resumo:
      "O rodapé da nota (IBSCBSTot) não é a soma dos itens — diferença de rateio ou item indTot=0 somado.",
    alcance: "lote",
    responsavel: "emissor_xml",
    causaProvavel:
      "O totalizador soma itens que não compõem o total (indTot=0) ou arredonda o total por critério diferente dos itens. Frete/desconto rateado entre itens é a causa mais comum.",
    sinais: { achados: ["TOTAL-W*", "TOTAL-VIBS-SOMA*"] },
    passosConfirmacao: [
      "Somar os itens manualmente e comparar com o rodapé.",
      "Verificar se há item com indTot=0 na nota.",
    ],
    correcao:
      "Corrigir o totalizador para somar exatamente os itens que compõem o total, com o mesmo rounding dos itens.",
    ticket: {
      titulo: "Totalização de IBS/CBS divergente — emissor",
      corpo: (_ctx, ev) =>
        [
          "**Defeito:** total de IBS/CBS do rodapé diferente da soma dos itens.",
          "",
          "**Evidências:**",
          ...ev.map((e) => `- ${e.rotulo}: ${e.valor}`),
          "",
          "**Correção esperada:** totalizar exatamente os itens com indTot=1, mesmo critério de arredondamento.",
        ].join("\n"),
    },
  },

  /* --------------------------------------------------------- presença */
  {
    id: "PD-SEM-GRUPO",
    nome: "Nota de 2026 sem o grupo IBS/CBS",
    resumo:
      "O grupo IBSCBS não foi informado. A nota é autorizada porque a rejeição 1115 está como implementação futura, mas a obrigação legal existe.",
    alcance: "todos_os_clientes",
    responsavel: "configuracao_erp",
    causaProvavel:
      "O emissor ainda não foi configurado para a reforma, ou o cadastro de produto não tem CST/cClassTrib de IBS/CBS, ou o cliente ainda está em versão de leiaute anterior.",
    sinais: { achados: ["PRESENCA-IBSCBS-AUSENTE"] },
    passosConfirmacao: [
      "Verificar a versão de leiaute instalada no emissor do cliente.",
      "Confirmar se o cadastro de produto tem os campos de IBS/CBS preenchidos.",
      "Confirmar o regime: CRT 3 é obrigado desde 03/08/2026; Simples a partir de 2027.",
    ],
    correcao:
      "Atualizar a versão de leiaute e parametrizar o cadastro de produto com CST/cClassTrib de IBS/CBS. A ausência gera exposição regulatória mesmo sem rejeição.",
    ticket: {
      titulo: "Grupo IBSCBS ausente — emissor não adequado à reforma",
      corpo: (_ctx, ev) =>
        [
          "**Defeito:** nota de 2026 sem o grupo de IBS/CBS.",
          "",
          "**Por que importa:** a rejeição 1115 está suspensa em produção (implementação futura), mas o preenchimento é obrigatório pela LC 214/2025 desde 01/01/2026 (regime normal desde 03/08/2026, Ato Conjunto RFB/CGIBS 4/2026).",
          "",
          "**Evidências:**",
          ...ev.map((e) => `- ${e.rotulo}: ${e.valor}`),
          "",
          "**Correção esperada:** atualizar leiaute e cadastro do produto.",
        ].join("\n"),
    },
  },

  /* ------------------------------------------------------- guia fiscal */
  {
    id: "PD-GUIA-DESATUALIZADA",
    nome: "Guia fiscal do cliente desatualizada (múltiplos defeitos simultâneos)",
    resumo:
      "Erros em famílias diferentes ao mesmo tempo indicam que a parametrização inteira é de período anterior — não é bug pontual.",
    alcance: "todos_os_clientes",
    responsavel: "configuracao_erp",
    causaProvavel:
      "Quando o laudo traz, na mesma nota, erro de alíquota + classificação + presença, a causa não é um bug: o conjunto de parâmetros é anterior à reforma e foi aplicado de forma parcial.",
    sinais: {
      achados: [],
      contexto: (ctx) => {
        const familias = new Set(
          ctx.achados
            .filter((a) => a.severidade === "erro" || a.severidade === "risco")
            .map((a) => a.categoria),
        );
        const criticas = ["configuracao", "classificacao", "presenca", "base"].filter((f) =>
          familias.has(f as never),
        );
        return criticas.length >= 2;
      },
    },
    passosConfirmacao: [
      "Verificar a data da última atualização da guia fiscal no cliente.",
      "Comparar a versão do leiaute instalado com a vigente (NT 2025.002 v1.60).",
    ],
    correcao:
      "Tratar como projeto de adequação, não como chamado técnico: atualizar guia, leiaute, cadastro de produto e motor de cálculo na ordem, com teste de nota em homologação antes da produção.",
    ticket: {
      titulo: "Adequação à reforma incompleta na guia do cliente",
      corpo: (_ctx, ev) =>
        [
          "**Diagnóstico:** múltiplos defeitos de famílias diferentes na mesma nota — a guia fiscal está desatualizada como um todo.",
          "",
          "**Evidências:**",
          ...ev.map((e) => `- ${e.rotulo}: ${e.valor}`),
          "",
          "**Recomendação:** tratar como projeto de adequação (leiaute + cadastro + motor), com nota de teste em homologação antes de publicar.",
        ].join("\n"),
    },
  },

  /* --------------------------------------------------------------- NFS-e */

  {
    id: "PD-NFSE-DETALHAMENTO",
    nome: "Emissor de DPS com a regra de `ind_gIBSCBS` invertida ou fixa",
    resumo:
      "O ERP adaptou o emissor de NF-e para DPS e deixou `ind_gIBSCBS` fixo (ou derivado errado do CST). O serviço sai sem IBS/CBS destacado ou detalhado onde não devia.",
    alcance: "todos_os_clientes",
    responsavel: "emissor_xml",
    causaProvavel:
      "`ind_gIBSCBS` está fixo em 0 (ou em 1) no template da DPS, em vez de derivar do CST. Como a Sefin Nacional calcula o tributo na autorização, a nota pode ser autorizada com o serviço efetivamente sem IBS/CBS.",
    sinais: { achados: ["NFSE-IND-NAO-DETALHA", "NFSE-IND-DETALHA-INDEVIDO"] },
    passosConfirmacao: [
      "Conferir no template da DPS como `ind_gIBSCBS` é preenchido (fixo ou derivado do CST).",
      "Testar com um CST de tributação integral (000): o campo deve sair 1.",
      "Testar com CST 400: o campo deve sair 0 e o grupo detalhado não deve existir.",
    ],
    correcao:
      "Derivar `ind_gIBSCBS` do CST no motor de emissão: 1 para CST de tributação, 0 para CST 400/410/800/811/820.",
    ticket: {
      titulo: "DPS com ind_gIBSCBS incoerente com o CST",
      corpo: (_ctx, ev) =>
        [
          "**Defeito:** o campo `ind_gIBSCBS` da DPS não acompanha o CST — sai sem o detalhamento do IBS/CBS (ou com detalhamento indevido).",
          "",
          "**Evidências:**",
          ...ev.map((e) => `- ${e.rotulo}: ${e.valor}`),
          "",
          "**Correção esperada:** derivar o campo do CST, não fixar no template. Validar com CST 000 (deve ser 1) e CST 400 (deve ser 0).",
        ].join("\n"),
    },
  },
  {
    id: "PD-NFSE-CLASSIFICACAO",
    nome: "DPS sem os campos de classificação da NT 009 (cIndOp, NBS)",
    resumo:
      "A nota é emitida sem `cIndOp` ou sem NBS. O layout passou a exigi-los, e a DPS é rejeitada na origem.",
    alcance: "todos_os_clientes",
    responsavel: "cadastro_produto",
    causaProvavel:
      "O cadastro de serviço do ERP não ganhou os campos novos da NT 009. O emissor manda a DPS no formato anterior e a prefeitura/ADN rejeita.",
    sinais: { achados: ["NFSE-CINDOP-AUSENTE", "NFSE-CINDOP-FORMATO", "NFSE-NBS-AUSENTE"] },
    passosConfirmacao: [
      "Confirmar se o cadastro de serviço tem `cIndOp` e NBS preenchidos.",
      "Conferir se o `cIndOp` tem 6 dígitos (Anexo VII da NT 009).",
      "Confirmar que a NBS tem 9 dígitos e corresponde ao serviço.",
    ],
    correcao:
      "Completar o cadastro de serviços com `cIndOp` (Anexo VII) e NBS, e passar a exigir os campos na inclusão de serviço novo.",
    ticket: {
      titulo: "DPS sem classificação NT 009 (cIndOp/NBS)",
      corpo: (_ctx, ev) =>
        [
          "**Defeito:** a DPS está sendo enviada sem os campos novos de classificação da NT 009 (cIndOp e/ou NBS).",
          "",
          "**Evidências:**",
          ...ev.map((e) => `- ${e.rotulo}: ${e.valor}`),
          "",
          "**Correção esperada:** completar o cadastro de serviço (cIndOp do Anexo VII + NBS) e obrigar o preenchimento no cadastro novo.",
        ].join("\n"),
    },
  },
  {
    id: "PD-NFSE-REGIME-SIMPLES",
    nome: "Regime do Simples na DPS fora do domínio",
    resumo:
      "`regApIBSCBSSN` recebeu valor fora de 1, 2 ou 3 — geralmente o código do regime do ICMS (CRT) usado por engano.",
    alcance: "lote",
    responsavel: "cadastro_produto",
    causaProvavel:
      "O ERP reaproveitou o código de regime do ICMS (CRT 1/2/3) no campo que a NT 009 criou para a forma de apuração do IBS/CBS no Simples.",
    sinais: { achados: ["NFSE-REGIME-SN"] },
    passosConfirmacao: [
      "Conferir o valor gravado em `regApIBSCBSSN`.",
      "Comparar com a tabela da NT 009 (1, 2 ou 3) — não é o CRT.",
    ],
    correcao:
      "Parametrizar `regApIBSCBSSN` com os valores da NT 009 e separar do campo de regime do ICMS.",
    ticket: {
      titulo: "regApIBSCBSSN inválido na DPS",
      corpo: (_ctx, ev) =>
        [
          "**Defeito:** o campo `regApIBSCBSSN` recebeu valor fora de 1/2/3.",
          "",
          "**Evidências:**",
          ...ev.map((e) => `- ${e.rotulo}: ${e.valor}`),
          "",
          "**Correção esperada:** usar os valores da NT 009 (não o CRT do ICMS).",
        ].join("\n"),
    },
  },
];

export interface DiagnosticoPadrao {
  padrao: PadraoDefeito;
  evidencias: EvidenciaPadrao[];
  /** Confiança do casamento — apresentada ao suporte, nunca escondida. */
  confianca: "alta" | "media";
}

/** Roda o catálogo contra o resultado da auditoria. */
export function diagnosticar(
  documento: DocumentoAuditado,
  itens: ItemRecalculado[],
  achados: AchadoAuditoria[],
): DiagnosticoPadrao[] {
  const ctx: ContextoDiagnostico = { documento, itens, achados };
  const saida: DiagnosticoPadrao[] = [];

  for (const padrao of PADROES) {
    const achadosCasados = padrao.sinais.achados.flatMap((s) => temAchado(ctx, s));
    const achadosOk = padrao.sinais.achados.length === 0 || achadosCasados.length > 0;
    const contextoOk = padrao.sinais.contexto ? padrao.sinais.contexto(ctx) : true;
    if (!achadosOk || !contextoOk) continue;

    const evidencias: EvidenciaPadrao[] = [];
    if (achadosCasados.length > 0) {
      evidencias.push({
        rotulo: "Achados correspondentes",
        valor: achadosCasados.map((a) => a.id).join(", "),
      });
    }
    const itensAfetados = itensComDiferencaBase(ctx);
    if (padrao.id === "PD-BASE-ICMS" || padrao.id === "PD-BASE-MAIOR") {
      evidencias.push({ rotulo: "Itens com base divergente", valor: String(itensAfetados.length) });
      evidencias.push({
        rotulo: "Impacto estimado",
        valor: reais(impactoBaseTotal(itensAfetados)),
      });
      const primeiro = itensAfetados[0];
      if (primeiro?.baseXml != null && primeiro.baseRecalculada != null) {
        evidencias.push({
          rotulo: "Exemplo (item 1)",
          valor: `XML ${reais(primeiro.baseXml)} × lei ${reais(primeiro.baseRecalculada)}`,
        });
      }
    }
    if (padrao.id === "PD-ALIQ-ANO") {
      evidencias.push({ rotulo: "Ano de emissão", valor: String(documento.anoEmissao ?? "—") });
    }
    if (padrao.id === "PD-GUIA-DESATUALIZADA") {
      const familias = [
        ...new Set(achados.filter((a) => a.severidade !== "info").map((a) => a.categoria)),
      ];
      evidencias.push({ rotulo: "Famílias com achado", valor: familias.join(", ") });
    }

    saida.push({
      padrao,
      evidencias,
      confianca:
        achadosCasados.length >= 2 || padrao.sinais.achados.some((s) => s.endsWith("*"))
          ? "alta"
          : "media",
    });
  }

  return saida;
}

/** Gera o texto do ticket de um padrão, pronto para colar no chamado. */
export function textoDoTicket(d: DiagnosticoPadrao, ctx: ContextoDiagnostico): string {
  return d.padrao.ticket.corpo(ctx, d.evidencias);
}

/** Contexto reconstruível a partir do relatório (para a tela). */
export function contextoDe(
  documento: DocumentoAuditado,
  itens: ItemRecalculado[],
  achados: AchadoAuditoria[],
): ContextoDiagnostico {
  return { documento, itens, achados };
}
