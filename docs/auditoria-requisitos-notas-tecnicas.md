# Auditoria de requisitos — Notas Técnicas vigentes × sistema

**Data da auditoria:** 14/12/2026 · **Repositório:** `Implantac/fiscal-friend-43` @ `4685145`
**Barra avaliada (definida pelo solicitante):** o laboratório deve fazer **tudo
que um emissor real faria, menos transmitir os documentos**, simulando a emissão
com **todas as regras tributárias vigentes**, e deve atender a **todos os
requisitos das notas técnicas** aplicáveis.

> **Veredito global: NÃO ATENDE a barra.** A fundação (numeração, chave,
> ciclo de vida, isolamento, auditoria) é sólida e honesta; a **emissão** é
> didática e de regime único; o **motor de cálculo com regras vigentes não
> existe**; XSD, assinatura, eventos e contingência não existem e estão
> declarados como inexistentes. O laboratório de análise (`src/auditor`) é a
> parte que conversa com as NTs — e ainda assim cobre dezenas de regras, não as
> centenas do MOC/NTs.

---

## 1. Método e limitações

1. Enumeração das notas técnicas **em vigor em 14/12/2026** por modelo, a partir
   dos portais oficiais (Portal NF-e, Portal CT-e, Portal MDF-e, gov.br/NFS-e,
   SVRS) — links na seção 7.
2. Extração dos grupos de requisito de cada NT.
3. Evidência no código (`arquivo:linha`), sempre conferida — não se aceita
   afirmação de documentação sem abrir o código.
4. Veredito por requisito: **ATENDE** / **PARCIAL** / **NÃO ATENDE**.

**Limitação declarada:** os PDFs originais das NTs não puderam ser abertos
automaticamente (os portais bloqueiam download sem sessão — mesma limitação já
registrada em `src/fiscal/regras-oficiais.ts`). Os requisitos abaixo vêm dos
portais, informes técnicos e fontes secundárias identificadas; **toda regra que
entrar em cálculo de produção exige conferência no documento original**, pelo
procedimento de `docs/atualizacao-normativa.md`. Onde a fonte foi secundária,
está marcado.

Fora de escopo desta auditoria: NF3e, NFCom, BP-e, DERE (declarados
`MODELOS_PENDENTES` em `src/knowledge/cobertura.ts`).

---

## 2. Notas técnicas em vigor (14/12/2026)

| Modelo | Nota técnica / ato | Assunto | Produção |
|---|---|---|---|
| NF-e/NFC-e | MOC 7.00 | Leiaute + regras de validação base | vigente |
| NF-e/NFC-e | NT 2025.002 (v1.50–v1.60) | RTC — IBS/CBS/IS no leiaute e regras | vigente (correções v1.50/52/53 **não adiadas**) |
| NF-e/NFC-e | NT 2026.001 v1.00 | NF-e ABI | **14/12/2026 (hoje)** |
| NF-e/NFC-e | NT 2026.005 v1.00 | Simples Nacional | **14/12/2026 (hoje)** |
| NF-e/NFC-e | NT 2026.006 v1.01 | RTC — vinculação com pagamento | **14/12/2026 (hoje)** |
| NF-e/NFC-e | NT 2026.007 v1.00/v1.10 | Cadastros LCC-RFB/CCC | vigente (sem adiamento) |
| NF-e/NFC-e | NT 2026.008 v1.00/1.01/**1.02** | Valor líquido (vUnComLiq/vProdLiq/vProdLiqTot) + ICMS previsto no pagamento antecipado; **remove UB16-10** | **14/12/2026 (hoje)** (NB01-30: 01/03/2027; VB01/I11c-10: futura) |
| NF-e/NFC-e | NT 2020.005 | `indSomaPISST`/`indSomaCOFINSST` | vigente |
| NF-e/NFC-e | IT 2025.002 **v1.71** | Tabela de classificação tributária (cClassTrib) | vigente (30/10/2026) |
| NF-e/NFC-e | Ato Conjunto RFB/CGIBS nº 7/2026 e nº 10/2026 | Aprovação de NTs e schemas da RTC | vigente |
| CT-e/CT-e OS | NT 2026.001 v1.01 e NT 2026.002 | RTC — vinculação com transação de pagamento | vigente |
| CT-e/CT-e OS | NT 2026.004 **v1.02** | Valor líquido + contingência (fim do EPEC e da FS-DA, exceto MG; **fim do CT-e Globalizado**) | **14/12/2026 (hoje)** |
| CT-e/CT-e OS | NT 2026.005 **v1.01** | Simples Nacional | **14/12/2026 (hoje)** |
| NFS-e | NT 009 v1.01/**v1.02** | Reforma (IBS/CBS), fórmulas, cIndOp, chave com série da DPS, emitRepres, condomínios | Releases 1–3 **em produção desde 08/12/2026**; **Release 4 em 24/12/2026** (Simples Nacional) |
| NFS-e | NT 004 + NT 007 (layout 1.01) e NT 008 (DANFSe) | Layout legado e impressão | transição vigente |
| NFS-e | Tabela `cIndOp` AnexoVII-IndOp_IBSCBS **v1.03.00** | Códigos de operação IBS/CBS | vigência 01/11/2026 |
| MDF-e | NT 2024.001 v1.02, NT 2024.002 v1.01, NT 2025.001 v1.03 | Leiaute/validação + CT-e simplificado + RTC | vigentes |
| MDF-e | NT 2026.001 v1.00 + Ajuste SINIEF 03/2026 | **CIOT obrigatório** no MDF-e | **23/11/2026 (em produção)** |

---

## 3. Scorecard por domínio funcional (a barra "emissor real, menos transmissão")

| # | Domínio | Veredito | Evidência-resumo |
|---|---|---|---|
| 1 | Geração de XML no **leiaute vigente completo** (todos os grupos dos modelos) | **NÃO ATENDE** | Geradores didáticos com subconjunto fixo (`src/simulation/documento-saida.ts`) |
| 2 | **Motor de cálculo tributário** com regras vigentes (CST/CSOSN, reduções, ST, DIFAL/FCP, monofásico, IPI, PIS/COFINS, Simples, IBS/CBS em transição, IS) | **NÃO ATENDE** | Domínio real não calcula nada (`documento.ts` recebe `valorTotalCentavos` pronto); simulador usa percentuais de cenário arbitrários |
| 3 | **Pré-validação** das regras de validação das NTs/MOC no fluxo de emissão | **PARCIAL** | O laboratório `src/auditor` aplica ~20 famílias (UB12/13/14/15/18/20/37/54a/56, W03/35/41/46/47/56, tolerâncias, fórmula NT 009) — mas **a emissão não executa validação nenhuma** |
| 4 | **Tabelas auxiliares** (cClassTrib, CST/CSOSN, CFOP, alíquotas, cIndOp) | **PARCIAL** | cClassTrib snapshot v1.71 (173 códigos) ✓ no laboratório; alíquotas 2026 + IBS 2027–2028 ✓; **CBS 2027 antecipada (publicada 27/11/2026) sem valor no código**; emissão não consulta nenhuma tabela |
| 5 | **Numeração, chave de acesso, DV, idempotência** | **ATENDE** (estrutural) | `chave-acesso.ts`, `numeracao.ts`, `documento.ts` — testados, inclui CNPJ alfanumérico (IN RFB 2.229/2024) |
| 6 | **Assinatura digital** (ICP-Brasil, A1/A3) | **NÃO ATENDE** (declarado) | `documento.ts:134` — bloqueio explícito com motivo |
| 7 | **Validação XSD** contra schema oficial da versão | **NÃO ATENDE** (declarado) | `documento.ts:132`; `documento-saida.ts:143` marca "Pendente de validação" |
| 8 | **Eventos** (cancelamento, carta de correção, inutilização, manifestação) | **NÃO ATENDE** (declarado) | Estados existem no ciclo de vida; geração de XML de evento não existe; portas de resposta oficial bloqueiam |
| 9 | **Contingência** (tpEmis, EPEC/FS-DA/off-line conforme NT 2026.004) | **NÃO ATENDE** | Interruptor fictício na tela NFC-e; nenhuma modalidade implementada |
| 10 | **DANFE/DANFSe/DACTE** em formato oficial | **NÃO ATENDE** | `documento-pdf.ts` é didático; nenhum leiaute oficial de impressão |
| 11 | **Ciclo de vida, multi-tenant (RLS), auditoria, sessão** | **ATENDE** (estrutural) | 11 estados com travas honestas; RLS `FORCE` **agora exercido contra Postgres real** (CI + `validacao-postgres.test.ts`) |
| 12 | **Ambiente** (`tpAmb`, marcação de simulação) | **ATENDE** | Simulador fixo em `tpAmb=2` com cabeçalho "SEM VALOR FISCAL"; `tpAmb=1` inalcançável na simulação |

**Leitura:** 2 domínios ATENDEM, 3 PARCIAIS, 7 NÃO ATENDEM. Para a barra
definida, os itens 1 e 2 são os bloqueadores estruturais: sem leiaute completo
e sem motor de regras, não há emissão simulada comparável à de um emissor real.

---

## 4. Matriz detalhada por nota técnica

### 4.1 NF-e 55 / NFC-e 65

| Requisito da NT | Sistema hoje | Evidência | Veredito |
|---|---|---|---|
| Leiaute completo MOC 7.00 (grupos `cobr`/`dup`, `infRespTec`, `exporta`, `autXml`, `vol`, QR real em `infNFeSupl`, grupos de ICMS por CST…) | `gerarNfe` emite um subconjunto: `ide` (com `indFinal`/`indPres`), `emit` fixo, `dest` simples, `det`/`total`/`transp`/`pag`/`infAdic` enxutos; **sem** `cobr`/`dup`, `infRespTec`, `exporta`, `autXml`, `vol`; `infNFeSupl` sai só com comentário ("qrCode… Pendente") | `documento-saida.ts:228-388` | **NÃO ATENDE** |
| NT 2026.008 — `vUnComLiq`, `vProdLiq`, `vProdLiqTot`, grupo ICMS previsto no pagamento antecipado, rejeições 1278–1283 (produção **hoje**) | Nenhum campo gerado nem validado. O laboratório cita a NT apenas para registrar a remoção de UB16-10 | `analisar.ts:845`; `matriz-cobertura…md §3` | **NÃO ATENDE** |
| NT 2026.005 — Simples Nacional (produção **hoje**) | Emissor fixa `ICMS00`/CST `00`; nenhum CSOSN/SN no XML gerado (a tabela CSOSN existe só no classificador) | `documento-saida.ts:312`; `classificacao.ts` | **NÃO ATENDE** |
| NT 2026.006 — vinculação com transação de pagamento | Nenhum grupo correspondente | — | **NÃO ATENDE** |
| NT 2026.007 — checagem de cadastros LCC-RFB/CCC | Sem consulta (sem integração); tampouco pré-validação local | — | **NÃO ATENDE** |
| NT 2025.002 — grupos `IBSCBS`/CST IBS-CBS/cClassTrib/regras UB da RTC na **emissão** | Comentário explícito no XML: *"Grupo de tributos… Pendente de validação — não gerado sem regra oficial validada"* | `documento-saida.ts:189-190` | **NÃO ATENDE** (emissão) |
| NT 2025.002 + IT 2025.002 v1.71 na **análise** | Presença/ausência de `IBSCBS`, CST × prefixo de cClassTrib, vigência, alíquota por ano, cálculo `base × alíquota` com tolerância de 1 centavo | `auditor-ibs-cbs.md §2` (13 famílias); `cclasstrib-v171.ts` | **PARCIAL** |
| NT 2020.005 — `indSomaPISST`/`indSomaCOFINSST` | Laboratório cobre (caso PIS-ST/COFINS-ST da matriz); emissor não gera PIS-ST/COFINS-ST | `matriz-cobertura…md §2` | **PARCIAL** |
| Base de cálculo (art. 12 LC 214/2025) | Recomposição no laboratório com aviso correto de que UB16-10 foi **removida** na NT 2026.008 v1.02 | `analisar.ts:814-845` | **PARCIAL** (análise) |
| Regras de validação do MOC (centenas de regras W/I/G/R/S…) | ~20 famílias no laboratório; **zero** no fluxo de emissão | `analisar.ts` | **PARCIAL** / **NÃO ATENDE** (emissão) |
| CST/tributos por regime (ICMS: redução, ST, DIFAL, FCP, monofásico, isento, suspenso; IPI; PIS/COFINS cumulativo/não-cumulativo) | Emissor: apenas `ICMS00`, `IPITrib` CST 50, `PISAliq`/`COFINSAliq` CST 01, percentuais de cenário com disclaimer | `documento-saida.ts:312-319`; `cobertura.ts` ("percentuais arbitrários de cenário") | **NÃO ATENDE** |

### 4.2 CT-e 57 / CT-e OS 67

| Requisito | Sistema hoje | Evidência | Veredito |
|---|---|---|---|
| NT 2026.004 v1.02 — valor líquido da prestação; fim do EPEC/FS-DA; **fim do CT-e Globalizado** (tudo **hoje**) | Nada implementado; emissor gera apenas `ICMS00` sobre a prestação | `documento-saida.ts:604-618` | **NÃO ATENDE** |
| NT 2026.005 v1.01 — Simples Nacional no CT-e | Nada | — | **NÃO ATENDE** |
| NT 2026.001/2026.002 — vinculação RTC | Nada | — | **NÃO ATENDE** |
| Extração/vinculação de documentos | Leitura por **regex no navegador** (a própria cobertura declara que não substitui parser validado) | `cobertura.ts` (cte57) | **PARCIAL** |
| Composição de frete/componentes | Soma para exibição; códigos não confirmados | `cobertura.ts` (cte57) | **PARCIAL** (didático) |

### 4.3 NFS-e national (DPS)

| Requisito | Sistema hoje | Evidência | Veredito |
|---|---|---|---|
| NT 009 — fórmula da base IBS/CBS (serviço − desconto − ajuste geral/imóveis − ISSQN + ajuste comércio exterior; PIS/COFINS só até 2026) | Implementada **e testada** no laboratório com fixtures independentes (2026 e 2027) | `regras-nfse.ts`; `expansao.test.ts`; matriz §4 | **ATENDE** (análise) |
| NT 009 — `cIndOp` (Anexo VII, 6 dígitos; tabela v1.03.00 vigente desde 01/11/2026) | Validado na análise; **não gerado na emissão** | `regras-nfse.ts:82-106` | **PARCIAL** |
| NT 009 v1.02 (Release 3, em produção **07–08/12/2026**) — chave de 53 posições com **série da DPS**, `emitRepres`, `gDesconto` de condomínios, `tpOper` | Nada implementado | `documento-saida.ts:479-530` (DPS simplificada, Id de 15 dígitos) | **NÃO ATENDE** |
| Grupos `IBSCBS`/`vAjusteBC` na DPS (Release 1) | Não gerados; `regTrib` sai como comentário "Pendente de validação" | `documento-saida.ts:504-521` | **NÃO ATENDE** (emissão) |
| Release 4 (24/12/2026) — Simples Nacional na NFS-e | Nada | — | **NÃO ATENDE** |
| Leiaute municipal (quando fora do padrão nacional) | Nenhum implementado (declarado) | `cobertura.ts` (nfse) | **NÃO ATENDE** (declarado) |

### 4.4 MDF-e 58

| Requisito | Sistema hoje | Evidência | Veredito |
|---|---|---|---|
| **NT 2026.001 + Ajuste SINIEF 03/2026 — CIOT obrigatório** (produção desde 23/11/2026) | `gerarMdfe` não emite CIOT nem grupo correspondente | `documento-saida.ts:903-960` | **NÃO ATENDE** |
| NT 2025.001 (RTC) / NT 2024.002 (CT-e simplificado) | Nada | — | **NÃO ATENDE** |
| Situação dos documentos manifestados | Não consultada (declarado) | `cobertura.ts` (mdfe58) | **NÃO ATENDE** (declarado) |

---

## 5. Requisitos transversais de um emissor real (menos transmissão)

| Requisito | Status | Observação |
|---|---|---|
| Reservar numeração atomicamente, idempotência de emissão | ✅ | Testado, inclui `duplicado: true` |
| Montar chave de acesso 44 pos. + DV módulo 11, CNPJ alfanumérico | ✅ | Verificado contra exemplo publicado do MOC 7.00 |
| **Calcular os tributos pela regra da operação** (regime, CST, UF, NCM, CFOP, data) | ❌ | **Maior lacuna.** Registro de regras: 5 regras `validada_tecnicamente` (chave/CFOP/CST) e **zero** `aprovada_para_uso`; o próprio motor se recusa a usá-las (`regras.ts:137`) |
| Gerar XML completo da versão vigente | ❌ | Só geradores didáticos de subconjunto |
| Validar contra XSD | ❌ | Declarado e bloqueado com mensagem honesta |
| Assinar com certificado ICP-Brasil | ❌ | Declarado e bloqueado |
| Pré-validar regras antes de "emitir" (evitar rejeição) | ⚠️ | Só existe como análise de XML já existente |
| Emitir eventos (cancelar, corrigir, inutilizar) | ❌ | Estados existem; geração não |
| Contingência conforme regra vigente da UF/modelo | ❌ | — |
| Impressão oficial (DANFE/DANFSe/DACTE) | ⚠️ | PDF didático com aviso |
| Tabelas vigentes consultadas no cálculo | ⚠️ | Existem snapshots, mas a emissão não os usa |
| Rastreabilidade/auditoria de tudo | ✅ | Auditoria em `auditoria` com contexto de tenant sob RLS |
| Manter `autorizado` inalcançável sem resposta oficial | ✅ | Correto e deve permanecer mesmo na barra "menos transmissão" |

---

## 6. Achados adicionais da auditoria

1. **Hoje entram em produção quatro NTs de NF-e e duas de CT-e** (2026.001,
   2026.005, 2026.006, 2026.008 / CT-e 2026.004, 2026.005) e a **Release 4 da
   NT 009 chega em 24/12/2026**. O sistema não implementa nenhuma delas — a
   janela de atraso está aberta agora.
2. **Documentação desatualizada:** `src/knowledge/cobertura.ts` (capacidade
   "multi-tenant… *nunca exercido contra Postgres real*") e
   `docs/relatorio-limitacoes.md §3.1` estão **falsos desde esta semana** — a
   suíte roda contra Postgres real no CI (job `postgres`) e localmente. Corrigir
   para não subestimar o próprio sistema.
3. **Alíquota antecipada da CBS 2027** (publicada na Calculadora de Tributos em
   27/11/2026, vigência 01/11/2026) não está em `ALIQUOTAS_POR_ANO` — a matriz
   já avisa que "CBS posterior fica sem valor fixo", mas a publicação já
   existe: conferir a fonte oficial e incorporar.
4. **Pontos positivos a registrar:** (a) o laboratório está *atualizado* —
   trata UB16-10 como removida conforme NT 2026.008 v1.02; (b) cClassTrib é
   snapshot v1.71, a versão vigente no IT 2025.002; (c) as travas de estado
   (`MOTIVO_INDISPONIVEL`) são modelos de honestidade de produto; (d) a
   aritmética é exata em `bigint` e há fixtures **independentes** do motor.
5. **Nome enganoso menor:** em `documento-saida.ts:264-268` a base de PIS/COFINS
   reutiliza a variável `bcIpi` (vProd − desconto, sem frete). O comportamento
   é aceitável para cenário didático, mas o nome convida a erro se alguém
   promover o código a cálculo real.

---

## 7. Fontes consultadas (14/12/2026)

- Portal Nacional da NF-e — Notas Técnicas e avisos de implantação:
  <https://www.nfe.fazenda.gov.br/portal/listaConteudo.aspx?tipoConteudo=04BIflQt1aY%3D>
- Portal do CT-e — Informes Técnicos (aviso de 13/11/2026 com o adiamento para
  14/12 e a lista de NTs): <http://www.cte.fazenda.gov.br/portal/informe.aspx>
- Portal do CT-e — Notas Técnicas 2026: <https://www.cte.fazenda.gov.br/portal/listaConteudo.aspx?tipoConteudo=Y0nErnoZpsg%3D>
- gov.br/NFS-e — Cronograma das Releases da NT 009 ( Releases 1–3 em produção
  08/12/2026; Release 4 em 24/12/2026):
  <https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/atualizacoes-e-implantacoes/cronograma-das-releases-da-nota-tecnica-009>
- gov.br/NFS-e — Releases 1, 2 e 3 em Produção (08/12/2026):
  <https://www.gov.br/nfse/pt-br/noticias/releases-1-2-e-3-em-producao>
- Portal MDF-e (NT 2026.001 v1.00 — CIOT) e SVRS — lista de NTs MDF-e/CT-e:
  <https://dfe-portal.svrs.rs.gov.br/Mdfe/Busca?palavraschave=2026>
- SVRS — IT 2025.002 v1.71 (classificação tributária, 30/10/2026):
  <https://dfe-portal.svrs.rs.gov.br/DFE/ClassificacaoTributaria>
- LC 214/2025 (texto compilado): <https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214.htm>
- Detalhamento da NT 2026.008 (fontes secundárias — conferir no original):
  <https://www.totvs.com/blog/fiscal-clientes/reforma-tributaria-nf-e-e-nfc-e-nt-2026-008-atualiza-prazo-dos-campos-de-valor-liquido/> ·
  <https://migrate.info/blog/brasil/rejeicoes-nfe-nfce-14-dezembro-regras-teste-audit-pro> ·
  <https://atvi.com.br/blog/nota-tecnica-2026-008-v1-02/>

---

## 8. Caminho até a barra (priorizado)

Ordem por bloqueio × valor — o produto A (conteúdo/análise) já existe; o que
falta é o produto B:

1. **Motor de cálculo tributário por operação** — CST/CSOSN × regime × UF ×
   data, reduções, ST, DIFAL/FCP, monofásico, IPI, PIS/COFINS, Simples,
   transição IBS/CBS/IS. Pré-requisito: promover regras de `validada_tecnicamente`
   a `aprovada_para_uso` pelo procedimento de `docs/atualizacao-normativa.md`
   (conferência no original + caso de teste + revisão). **É o item que separa
   "simulador" de "emissor".**
2. **Gerador de XML no leiaute vigente** — todos os grupos dos modelos 55/65/57/67/58
   e DPS nacional, incluindo os campos das NTs de 14/12 (valor líquido, Simples,
   vinculação) e da NT 009 (chave com série, `emitRepres`, `IBSCBS`).
3. **Pré-validação no fluxo de emissão** — reaproveitar as famílias já
   implementadas no `src/auditor` como gate antes de gerar o documento, e
   crescer a cobertura a partir do MOC/NTs vigentes.
4. **XSD server-side** — schemas oficiais versionados + validação antes de
   assinar (sem isso, "xml_validado" continua sendo opinião — já declarado
   corretamente).
5. **Assinatura digital** — A1 em repositório de segredos server-side; sem ela
   o documento não tem valor jurídico, mesmo que nunca seja transmitido.
6. **Eventos estruturados** — XML de cancelamento, carta de correção e
   inutilização com as mesmas travas do ciclo de vida (continuando a exigir
   resposta oficial para estados finais).
7. **Contingência** — modalidades vigentes por modelo/UF, substituindo o
   interruptor fictício.
8. **Ritmo normativo** — rotina de ingesta para: cronograma da NT 009
   (Release 4 em 24/12/2026), CBS 2027, NTs adiadas para 14/12 e próximas
   publicações, pelo gatilho já definido em `docs/atualizacao-normativa.md §7`.

**Decisão de produto envolvida:** a barra pede "emissor menos transmissão", mas
a documentação atual posiciona o produto como "não é emissor". Chegar à barra é
uma decisão de produto; as travas honestas (especialmente `autorizado`
inalcançável sem resposta oficial) devem permanecer intactas.
