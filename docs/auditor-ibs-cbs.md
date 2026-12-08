# Auditor de XML fiscal — IBS/CBS

> **Estado:** implementado e testado em 2026-12-08. Cobre NF-e (55) e NFC-e (65).
> Tabelas versionadas: NT 2025.002-RTC v1.60 (04/12/2026) e IT 2025.002 v1.71.

## 1. A tese: o autorizador não confere a base

Este é o fato que dá razão de existir ao produto, e ele é documentado pela
própria SEFAZ:

- A regra **UB16-10** da NT 2025.002 confere se `vBC` (base do IBS/CBS) é igual
  à soma dos campos do item (art. 12 da LC 214/2025). Essa regra está marcada
  como **"implementação futura, aguardando orientação normativa"** e foi
  **removida pela NT 2026.008**.
- O que o autorizador confere é apenas `valor = base informada × alíquota`
  (UB35/54/67-10, rejeições 1041/1052/1069), com tolerância de **1 centavo**.

Consequência, e é ela que o suporte precisa entender:

> Uma nota pode ser **autorizada com base de cálculo errada** — porque a SEFAZ
> nunca comparou o `vBC` com os campos que o compõem. Zero rejeição, imposto
> errado.

O erro clássico: o ERP inclui o **ICMS na base do IBS/CBS**. ICMS é "por
dentro" (integra a própria base), mas de 2026 a 2032 ele **não** integra a base
do IBS/CBS (art. 12, § 2º, V). Quem reaproveita a rotina de ICMS para montar a
base nova produz exatamente esse erro — e a nota passa.

Este auditor fecha a lacuna: recalcula a base pela composição legal e compara
com o que o ERP gravou.

## 2. O que é verificado

| # | Família | Verificação | Base técnica | Resultado |
|---|---|---|---|---|
| 1 | estrutura | XML abre, chave presente, modelo no escopo | leiaute 4.00 | erro |
| 2 | presença | grupo `IBSCBS` existe a partir de 2026 | LC 214/2025; Ato Conjunto RFB/CGIBS 4/2026; UB12-10 / **1115** | risco |
| 3 | presença | `gIBSCBS` não aparece em CST que não admite cálculo | tabela CST (ind_gIBSCBS); UB15-10 / **1021** | erro |
| 4 | classificação | CST existe na tabela de IBS/CBS (≠ CST de ICMS) | IT 2025.002 | erro |
| 5 | classificação | cClassTrib pertence ao CST (3 primeiros dígitos) | IT 2025.002; **1024** | erro |
| 6 | classificação | cClassTrib com redução exige `gRed` | LC 214/2025; UB20-10 / **1033** | risco |
| 7 | configuração | alíquota da parcela confere com o ano | LC 214 arts. 343/344/346; UB18/37/56-10 | erro |
| 8 | cálculo | `valor = base do XML × alíquota efetiva` (tol. 1 centavo) | UB35/54/67-10; **1041/1052/1069** | erro |
| 9 | **base** | `vBC` = composição do art. 12 | **UB16-10** (não implementada no autorizador) | **risco** |
| 10 | totalização | totais = soma dos itens | W35/W41/W46/W47/W56-10 | erro |
| 11 | totalização | `vIBS = vIBSUF + vIBSMun` | UB54a-10 | erro |
| 12 | arredondamento | diferença de exatamente 1 centavo | tolerância UB35/54/67-10 | alerta |
| 13 | vNF | `vNF` pela fórmula do MOC (IBS/CBS ainda **não** somam ao vNF) | MOC NF-e | alerta |

A separação entre **erro** (rejeita) e **risco** (passa, mas está errado) é
deliberada: são os dois desfechos possíveis e confundi-los faz o suporte brigar
com a SEFAZ por um lado e perder o cliente por outro.

### 2.1 A composição da base (verificação 9)

Fórmula implementada, idêntica a UB16-10:

```
vBC = (+) vProd (+) vServ (+) vFrete (+) vSeg (+) vOutro (+) vII (+) vIS
      (−) vDesc (−) vPIS (−) vCOFINS (−) vICMS (−) vICMSUFDest
      (−) vFCP (−) vFCPUFDest (−) vICMSMono (−) vISSQN
```

Detalhes que evitam falso positivo:

- **ICMS total** = `vICMS + vICMSST + vFCP + vFCPST + vICMSMono + vICMSMonoRet
  + vICMSMonoReten + vICMSUFDest + vFCPUFDest`. CST de não tributação não
  destaca nada — soma zero sem tratamento especial.
- **PIS/COFINS** = os destacados na operação (`vPIS`, `vCOFINS`); os de
  substituição (`vPISST`/`vCOFINSST`) não entram, salvo quando compõem o total
  da nota (exceções da UB16-10).
- **IPI** não entra (art. 12, § 2º, II), nem para frente nem para trás.
- Diferença de até 1 centavo não gera achado de base (empate de arredondamento).

## 3. Alíquotas por ano (com o que é fato e o que não é)

| Ano | IBS UF | IBS Mun | CBS | Status |
|---|---|---|---|---|
| 2026 | 0,10% | 0,00% | 0,90% | **lei** — LC 214/2025, arts. 343 e 346 |
| 2027–2028 | 0,05% | 0,05% | *pendente* | IBS por lei (art. 344); CBS é alíquota de referência **− 0,1 p.p.** (art. 347), **depende de resolução do Senado** |

Em 08/12/2026 o Senado ainda não havia publicado a resolução; o TCU calculou a
referência em 11,3468% e a MP 1.399/2026 fixou valores para 2027. Por isso o
auditor **não inventa** a CBS de 2027: quando o ano é 2027+, a verificação de
alíquota vira um achado informativo ("depende de resolução") em vez de comparar
com um número provisório.

Quando a planilha oficial de alíquotas for publicada, basta acrescentar o ano em
`ALIQUOTAS_POR_ANO` (`src/auditor/tabelas.ts`) — nada mais muda.

## 4. O que este auditor NÃO faz

- **Não decide enquadramento.** Não sabe se o produto tem redução de 60%, se o
  destinatário tem benefício, se a operação é ZFM. Ele audita a aritmética e a
  compatibilidade formal; o enquadramento é do contador do cliente.
- **Não valida contra XSD.** Um XML fora do schema oficial pode ser lido aqui e
  auditado nos valores; a conformidade de schema continua sendo do emissor.
- **Não cobre CT-e (57/67), MDF-e (58) e NFS-e.** Esses modelos têm notas
  técnicas próprias (NT 2026.002 do CT-e, NT 009 da NFS-e). A arquitetura está
  preparada para receber `extrairDocumento` específico por modelo, mas hoje o
  escopo declarado é 55/65 — e a tela avisa quando o modelo é outro.
- **A tabela cClassTrib é um subconjunto** (códigos de uso corrente da versão
  1.71, que tem 173 códigos). Código fora do subconjunto gera achado
  **informativo**, nunca "inválido" — porque afirmar invalidez sem a tabela
  completa seria inventar.
- **Não autentica nem persiste.** O XML é analisado no navegador e não vai a
  servidor nenhum. Não há histórico entre sessões.
- **Não substitui a calculadora oficial da Receita** (API open source do
  Serpro). Quando o advogado do cliente pedir a "fonte", a calculadora oficial é
  a referência; este auditor existe para achar o erro antes do cliente levar o
  caso ao contencioso.

## 5. Arquitetura

```
src/auditor/
  parser.ts          parser XML com número de linha, sem DOMParser (roda em Node
                     e no browser); recusa DOCTYPE (billion laughs)
  tabelas.ts         CST IBS/CBS (18), cClassTrib (subconjunto v1.71),
                     alíquotas por ano com fonte e status
  tipos.ts           modelo do relatório (documento, achados, itens recalculados)
  motor.ts           recomposição da base (art. 12) + dupla expectativa:
                     esperadoSefaz (base do XML) × recalculadoLegal (base da lei)
  analisar.ts        orquestrador: 13 famílias de verificação, ordenação por
                     severidade e linha, resumo com veredito
  amostras.ts        5 XMLs de demonstração (correta, ICMS na base, CST×cClassTrib,
                     1 centavo, sem grupo) — usados na tela e nos testes
  simulacao-xml.ts   gerador de cenário (a segunda porta de entrada)
  auditor.test.ts    14 testes do motor e dos achados
  simulacao.test.ts  7 testes de integração simulador × auditor

src/routes/auditor.tsx             tela: upload/colar XML + aba de simulação
src/components/auditor/
  AnalyzerHeader.tsx    resumo copiável para o ticket + download do XML
  DecomposicaoBase.tsx  composição da base centavo a centavo, 3 colunas de conferência
  SimuladorNota.tsx     formulário de cenário com seletor de defeito
```

### 5.1 A dupla expectativa do motor

`recalcularItem` devolve, para cada parcela (IBS UF, IBS Mun, CBS):

- `esperadoSefaz` = **base do XML** × alíquota → divergir é **rejeição**;
- `recalculadoLegal` = **base da lei** × alíquota → divergir é **imposto errado**.

Misturar as duas produziria o relatório confuso que este produto substitui: um
erro de base apareceria como "erro de multiplicação" e o suporte corrigiria o
lugar errado.

## 6. Amostras de demonstração

| Amostra | O que demonstra | Achado esperado |
|---|---|---|
| Nota correta (2026) | referência de nota fechando | nenhum |
| ICMS dentro da base | erro que a SEFAZ **autoriza** | `BASE-UB16-10` (risco), diferença de R$ 171,70 |
| CST × cClassTrib incompatível | CST 000 com 200034 | `CLASSIF-CST-X-CCLASSTRIB` (erro, rej. 1024) |
| Diferença de 1 centavo | arredondamento | `ARRED` (alerta) |
| Sem grupo IBSCBS em 2026 | omissão legal sem rejeição | `PRESENCA-IBSCBS-AUSENTE` (rej. 1115 futura) |

## 7. Pendências declaradas

1. **CBS de 2027+** — aguardando resolução do Senado; o código não escolhe
   número provisório.
2. **Tabela cClassTrib completa** — hoje subconjunto; expandir com a planilha
   oficial quando alguém validar a versão.
3. **UB16-10 oficial** — a implementação segue o texto do art. 12 e a redação da
   regra na v1.51/v1.52; se a SEFAZ publicar orientação normativa mudando a
   composição, o motor precisa de nova versão de `motor.ts` e de caso de teste.
4. **CT-e/MDF-e/NFS-e** — fora do escopo desta versão, com a arquitetura pronta.
5. **Persistência de laudos** — hoje efêmera; o histórico por cliente/tenant
   pertence à camada de servidor (`src/fiscal/servidor/`), que já existe.

---

## 8. Catálogo de defeitos (2026-12-08)

Um achado responde "o que está errado". O catálogo responde "de quem é o
chamado" — e é isso que poupa a investigação de duas horas.

### 8.1 Como funciona

`src/auditor/padroes.ts` registra 10 padrões. Cada um casa por **sinais
obrigatórios** (IDs de achado + condições de contexto sobre o documento). O
mesmo laudo pode disparar vários padrões — "ICMS na base" e "guia fiscal
desatualizada" coexistem, e ambos os tickets são legítimos.

Cada padrão entrega:

- **causa provável** no ERP;
- **responsável técnico** (motor fiscal, cadastro de produto, emissor, configuração, processo);
- **passos de confirmação** (o que abrir e comparar);
- **correção**;
- **alcance** (nota isolada / lote / todos os clientes) e **confiança**;
- **ticket pronto** com fundamento legal e evidências.

| ID | Padrão | Responsável |
|---|---|---|
| PD-BASE-ICMS | ICMS dentro da base do IBS/CBS | Motor fiscal |
| PD-BASE-MAIOR | Base maior que a lei (componente indevido) | Motor fiscal |
| PD-CST-ISCMS | CST de ICMS usado no lugar do CST de IBS/CBS | Cadastro de produto |
| PD-CST-X-CCLASSTRIB | Par CST × cClassTrib incompatível (1024) | Cadastro de produto |
| PD-REDUCAO-SEM-GRED | Benefício sem grupo de redução | Motor fiscal |
| PD-ALIQ-ANO | Alíquotas de outro ano (tabela desatualizada) | Parametrização |
| PD-ARREDONDAMENTO | Critério de arredondamento divergente | Motor fiscal |
| PD-TOTALIZACAO | Totalizador divergente dos itens | Emissor |
| PD-SEM-GRUPO | Nota de 2026 sem grupo IBS/CBS | Parametrização |
| PD-GUIA-DESATUALIZADA | Múltiplos defeitos simultâneos → adequação incompleta | Parametrização |

### 8.2 Memória de casos

`src/auditor/memoria.ts` guarda, em `localStorage`, um registro **mínimo** por
auditoria: CNPJ do emitente, contadores, padrões e uma assinatura do conjunto
de achados — nunca o XML nem dados do destinatário. Na auditoria seguinte, se a
assinatura já apareceu, a tela diz **"já vimos este caso"**, com quantas vezes e
desde quando. É o mecanismo que transforma atendimento em conhecimento.

A persistência local é deliberada: mandar o histórico para servidor contrariaria
a promessa de que o XML não sai da máquina.

## 9. Laudo em PDF

`src/auditor/laudo-pdf.ts` gera o laudo A4 com: identificação do documento,
veredito, padrões reconhecidos, tabela de achados (severidade, regra,
rejeição, linha, impacto), composição da base item a item (com as três colunas
— no XML, pela base do XML, pela base da lei) e o aviso metodológico com a
versão das tabelas. Marca da softwarehouse opcional no cabeçalho.

Também há o `laudoEmTexto()` para ticket que não aceita anexo.

## 10. Expansão: CT-e e NFS-e

A partir de 2026-12-08 o auditor reconhece a **família documental pelo XML** —
o usuário não escolhe o modelo.

### 10.1 CT-e (modelos 57 e 67) — NT 2026.002 v1.01

- O grupo `imp/IBSCBS` ocorre **uma vez por documento** (não por item).
- A base é o valor da prestação (`vPrest/vTPrest`) menos o ICMS destacado.
- Rejeição **310** ("IBS/CBS não informado") em homologação; produção como
  implementação futura na v1.01.
- Alíquota da CBS em 2026 = 0,90% (rejeição **326** se divergir).

### 10.2 NFS-e (DPS) — NT 009/2026 v1.01

- Na NT 009, `CST` e `cClassTrib` **subiram** para `IBSCBS/valores/trib`,
  antes de `gIBSCBS` (o leiaute anterior os tinha dentro de `gIBSCBS`).
  O auditor lê os dois posicionamentos.
- **A fórmula da base muda em 2027** e este é um dos defeitos mais prováveis
  de ERP que congelou código:

```
até 2026:   vBC = vServ − descIncond − ajustes − vISSQN − vPIS − vCOFINS
2027–2032:  vBC = vServ − descIncond − ajustes − vISSQN
```

- Regras citadas: **E0959** (cClassTrib × CST), **E0960/E0961** (gIBSCBS em CST
  que não admite cálculo), **E0322** (NBS obrigatória quando há IBS/CBS).
- Observação honesta da NT: na NFS-e o emissor **não calcula** IBS/CBS — a
  Sefin calcula na autorização. O que precisa estar certo é a classificação
  (CST, cClassTrib, cIndOp), e é nessa parte que a auditoria mais ajuda.

### 10.3 Limites da expansão

- `cIndOp` (indicador de operação da NFS-e) **não é validado** contra a tabela
  do Anexo VII — ela não foi catalogada aqui. A tela mostra o valor encontrado.
- CT-e OS (67) usa o mesmo `imp/IBSCBS` do CT-e, mas tem leiaute próprio de
  prestação; a extração foi escrita para o 57 e trata o 67 pelo mesmo caminho.
- MDF-e (58) segue fora do escopo.

## 11. Regras próprias da NFS-e (NT 009)

A DPS não é uma NF-e com outro nome e o emissor que só trocou o leiaute erra
exatamente nos campos novos. A regra que governa esta família:

> **A Sefin Nacional calcula o IBS/CBS na autorização.** O emissor não precisa
> acertar valor — precisa acertar **classificação**.

Por isso os achados da NFS-e são de presença e coerência, não de cálculo.
`src/auditor/regras-nfse.ts`.

| ID | Rejeição | O que pega |
|---|---|---|
| `NFSE-CINDOP-AUSENTE` | E0855 | `cIndOp` não informado |
| `NFSE-CINDOP-FORMATO` | E1235 | `cIndOp` fora dos 6 dígitos do Anexo VII |
| `NFSE-NBS-AUSENTE` | E0322 | grupo IBS/CBS presente sem NBS |
| `NFSE-IND-NAO-DETALHA` | E0901 | `ind_gIBSCBS = 0` num CST que exige detalhamento |
| `NFSE-IND-DETALHA-INDEVIDO` | E0901 | `ind_gIBSCBS = 1` em CST 400/410/800/811/820 |
| `NFSE-DETALHE-SEM-GRUPO` | E0958 | declarou detalhamento sem enviar `gIBSCBS` |
| `NFSE-CST-CCLASSTRIB` | 1024 | prefixo do cClassTrib diferente do CST |
| `NFSE-REGIME-SN` | E1235 | `regApIBSCBSSN` fora de 1/2/3 |

### O mais caro: `ind_gIBSCBS` incoerente

Um emissor adaptado costuma deixar `ind_gIBSCBS` **fixo** (normalmente em 0).
Num CST 000, isso manda a Sefin não destacar nada: **o serviço é autorizado sem
IBS/CBS**. É o defeito de maior impacto financeiro da família e não gera
rejeição — só some com o tributo. A amostra `dpsDefeitosNt009` reproduz isso
junto com NBS ausente, cClassTrib com prefixo errado, `cIndOp` truncado e
`regApIBSCBSSN` inválido.

### Catálogo

Três padrões novos (`padroes.ts`, agora **13**):

| Padrão | Responsável | Alcance |
|---|---|---|
| `PD-NFSE-DETALHAMENTO` | emissor de XML | todos os clientes |
| `PD-NFSE-CLASSIFICACAO` | cadastro de produto | todos os clientes |
| `PD-NFSE-REGIME-SIMPLES` | cadastro de produto | lote |

### Limite conhecido

Não validamos o domínio completo do `cIndOp` (Anexo VII tem centenas de
códigos) nem o vínculo NBS × cTribNac. Conferimos formato e presença — o
bastante para separar "ERP desatualizado" de "nota errada".

