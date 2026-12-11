# Auditor de XML fiscal — IBS/CBS

> **Estado:** revisão de cobertura em 2026-12-08. Há testes para NF-e/NFC-e,
> CT-e 57 e cenários selecionados de NFS-e/DPS; veja a matriz para limites.
> Tabelas versionadas: NT 2025.002-RTC v1.60 e IT 2025.002 v1.71.

## 1. Propósito e interpretação segura

Este laboratório recalcula parcelas e aponta divergências para ajudar a equipe
de suporte a investigar problemas tributários. Ele **não** transmite,
autoriza ou valida documentos contra todos os autorizadores.

A regra UB16-10 apareceu na NT 2025.002 como validação de composição da base e
foi listada entre as regras removidas na NT 2026.008 v1.02 para NF-e/NFC-e.
Isso é uma informação de cronologia do leiaute, não uma regra universal para
todos os modelos e ambientes. O achado de base deste projeto é uma comparação
interna do laboratório com a composição legal de referência — não previsão de
rejeição, prova de autorização, nem conclusão de que o autorizador atual deixa
passar uma operação.

A base legal continua dependente do modelo, da operação, dos campos presentes e
da vigência. Use a composição item a item para levantar uma hipótese e confira-a
com a documentação oficial vigente e o responsável fiscal.

O escopo local inclui NF-e/NFC-e, um caminho de extração para CT-e e regras
selecionadas de NFS-e/DPS. A profundidade de testes não é igual entre modelos;
a matriz em [`matriz-cobertura-laboratorio-fiscal.md`](./matriz-cobertura-laboratorio-fiscal.md)
lista as amostras e lacunas.

## 2. O que é verificado

| #   | Família        | Verificação                                                    | Base técnica                                                               | Resultado                |
| --- | -------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------ |
| 1   | estrutura      | XML abre, chave presente, modelo no escopo                     | leiaute 4.00                                                               | erro                     |
| 2   | presença       | grupo `IBSCBS` existe a partir de 2026                         | LC 214/2025; Ato Conjunto RFB/CGIBS 4/2026; UB12-10 / **1115**             | risco                    |
| 3   | presença       | `gIBSCBS` não aparece em CST que não admite cálculo            | tabela CST (ind_gIBSCBS); UB15-10 / **1021**                               | erro                     |
| 4   | classificação  | CST existe na tabela de IBS/CBS (≠ CST de ICMS)                | IT 2025.002                                                                | erro                     |
| 5   | classificação  | cClassTrib pertence ao CST (3 primeiros dígitos)               | IT 2025.002; **1024**                                                      | erro                     |
| 6   | classificação  | cClassTrib com redução exige `gRed`                            | LC 214/2025; UB20-10 / **1033**                                            | risco                    |
| 7   | configuração   | alíquota da parcela confere com o ano                          | LC 214 arts. 343/344/346; UB18/37/56-10                                    | erro                     |
| 8   | cálculo        | `valor = base do XML × alíquota efetiva` (tol. 1 centavo)      | UB35/54/67-10; **1041/1052/1069**                                          | erro                     |
| 9   | **base**       | `vBC` comparada à composição de referência do art. 12          | comparação interna; UB16-10 foi listada como removida na NT 2026.008 v1.02 | **risco de laboratório** |
| 10  | totalização    | totais = soma dos itens                                        | W35/W41/W46/W47/W56-10                                                     | erro                     |
| 11  | totalização    | `vIBS = vIBSUF + vIBSMun`                                      | UB54a-10                                                                   | erro                     |
| 12  | arredondamento | diferença de exatamente 1 centavo                              | tolerância UB35/54/67-10                                                   | alerta                   |
| 13  | vNF            | `vNF` pela fórmula do MOC (IBS/CBS ainda **não** somam ao vNF) | MOC NF-e                                                                   | alerta                   |

As severidades **erro**, **risco**, **alerta** e **info** são classificações do
laboratório. Elas não significam automaticamente que um autorizador rejeitará
ou aceitará o documento; o resultado real depende do modelo, leiaute, versão,
ambiente e vigência da regra. A revisão fiscal deve separar erro de aritmética,
divergência legal e regra de validação documental.

### 2.1 A composição de referência para NF-e/NFC-e

Fórmula local de comparação, baseada no art. 12 e na composição descrita em versões da UB16-10; não é validador de rejeição e há exceções de documento/campo:

```
vBC = (+) vProd (+) vServ (+) vFrete (+) vSeg (+) vOutro (+) vII (+) vIS
      (−) vDesc (−) vPIS (−) vCOFINS (−) vICMS (−) vICMSUFDest
      (−) vFCP (−) vFCPUFDest (−) vICMSMono (−) vISSQN
```

Detalhes que evitam falso positivo:

- **ICMS total** = `vICMS + vICMSST + vFCP + vFCPST + vICMSMono + vICMSMonoRet
  - vICMSMonoReten + vICMSUFDest + vFCPUFDest`. CST de não tributação não
    destaca nada — soma zero sem tratamento especial.
- **PIS/COFINS-ST** = os valores e indicadores `indSomaPISST`/
  `indSomaCOFINSST` são extraídos; o laboratório subtrai a parcela ST somente
  quando o indicador não é `1`, conforme a exceção da composição publicada.
  Há caso de teste para os dois estados. Confirme a versão do documento e a
  regra aplicável antes de generalizar.
- **IPI** não entra (art. 12, § 2º, II), nem para frente nem para trás.
- Diferença de até 1 centavo não gera achado de base (empate de arredondamento).

## 3. Alíquotas por ano (com o que é fato e o que não é)

| Ano       | IBS UF | IBS Mun | CBS        | Status                                                                                                             |
| --------- | ------ | ------- | ---------- | ------------------------------------------------------------------------------------------------------------------ |
| 2026      | 0,10%  | 0,00%   | 0,90%      | **lei** — LC 214/2025, arts. 343 e 346                                                                             |
| 2027–2028 | 0,05%  | 0,05%   | _pendente_ | IBS por lei (art. 344); CBS é alíquota de referência **− 0,1 p.p.** (art. 347), **depende de resolução do Senado** |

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
- **Cobertura por modelo é desigual.** Há extração/testes selecionados para
  CT-e 57 e NFS-e/DPS nacional; isso não implica cobertura completa de CT-e OS
  67, variações municipais, eventos, leiaute integral ou todas as regras de
  cada NT. MDF-e 58 continua fora do escopo.
- **A tabela cClassTrib é um snapshot completo da v1.71** (173 códigos), com
  descrições, percentuais de redução, vigências e indicadores de modelo. Código
  fora do snapshot gera achado informativo, não decisão de invalidade: pode
  pertencer a versão posterior. Confirme a fonte vigente na data do fato.
- **Não autentica nem persiste.** Na tela do laboratório, a análise em lote
  permanece no navegador e os XMLs não são enviados ao servidor. Não há
  histórico entre sessões.
- **Não substitui a calculadora oficial da Receita** nem a interpretação do
  responsável fiscal. Confirme cada hipótese em documentação primária vigente.

## 5. Arquitetura

```
src/auditor/
  parser.ts          parser XML com número de linha, sem DOMParser (roda em Node
                     e no browser); recusa DOCTYPE (billion laughs)
  tabelas.ts         CST IBS/CBS (18), cClassTrib v1.71 (snapshot completo),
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

- `esperadoSefaz` = **base do XML** × alíquota — referência aritmética; eventual rejeição depende da regra vigente para o modelo e o ambiente;
- `recalculadoLegal` = **base recomposta pelo cenário/modelo coberto** × alíquota — divergência é sinal para revisão fiscal, não conclusão automática de imposto errado.

Misturar as duas produziria o relatório confuso que este produto substitui: um
erro de base apareceria como "erro de multiplicação" e o suporte corrigiria o
lugar errado.

## 6. Amostras de demonstração

| Amostra                           | O que demonstra                     | Achado esperado                                                          |
| --------------------------------- | ----------------------------------- | ------------------------------------------------------------------------ |
| Nota correta (2026)               | referência de nota fechando         | nenhum                                                                   |
| ICMS dentro da base de referência | divergência sintética a revisar     | `BASE-UB16-10` (risco de laboratório), diferença de R$ 171,70            |
| CST × cClassTrib incompatível     | CST 000 com 200034                  | `CLASSIF-CST-X-CCLASSTRIB` (erro, rej. 1024)                             |
| Diferença de 1 centavo            | arredondamento                      | `ARRED` (alerta)                                                         |
| Sem grupo IBSCBS em 2026          | campo ausente segundo a regra local | `PRESENCA-IBSCBS-AUSENTE`; validar aplicabilidade e calendário do modelo |

## 7. Pendências declaradas

1. **CBS de 2027+** — manter não especificada até verificar a resolução e o
   ato oficial vigentes na data do fato gerador.
2. **Atualização do snapshot cClassTrib** — o v1.71 cobre 173 códigos; revisar
   ao surgir versão nova e ampliar testes de modelo/vigência por data.
3. **Composição NF-e/NFC-e** — ampliar fixtures independentes para totalização,
   rateios, operações de importação e demais situações ainda não cobertas.
4. **CT-e OS e cobertura ampla da NFS-e** — faltam mais leiautes, casos-limite,
   variações e validação externa; MDF-e continua fora do escopo.
5. **Persistência de laudos** — o laboratório não mantém histórico entre
   sessões.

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

| ID                    | Padrão                                                | Responsável         |
| --------------------- | ----------------------------------------------------- | ------------------- |
| PD-BASE-ICMS          | ICMS dentro da base do IBS/CBS                        | Motor fiscal        |
| PD-BASE-MAIOR         | Base maior que a lei (componente indevido)            | Motor fiscal        |
| PD-CST-ISCMS          | CST de ICMS usado no lugar do CST de IBS/CBS          | Cadastro de produto |
| PD-CST-X-CCLASSTRIB   | Par CST × cClassTrib incompatível (1024)              | Cadastro de produto |
| PD-REDUCAO-SEM-GRED   | Benefício sem grupo de redução                        | Motor fiscal        |
| PD-ALIQ-ANO           | Alíquotas de outro ano (tabela desatualizada)         | Parametrização      |
| PD-ARREDONDAMENTO     | Critério de arredondamento divergente                 | Motor fiscal        |
| PD-TOTALIZACAO        | Totalizador divergente dos itens                      | Emissor             |
| PD-SEM-GRUPO          | Nota de 2026 sem grupo IBS/CBS                        | Parametrização      |
| PD-GUIA-DESATUALIZADA | Múltiplos defeitos simultâneos → adequação incompleta | Parametrização      |

### 8.2 Memória de casos

`src/auditor/memoria.ts` guarda em `localStorage` até 200 resumos para detectar
recorrências: nome/CNPJ do emitente, chave, modelo, ano, contadores e padrões —
nunca o XML completo nem dados do destinatário. A tela informa isso antes da
análise e oferece **Apagar histórico local**. A persistência não sai do navegador;
ela continua sensível e deve ser apagada em computador compartilhado ou de
atendimento público.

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

### 10.1 CT-e — cobertura sintética

A extração do CT-e (modelo 57) representa o grupo de IBS/CBS do documento e
possui uma amostra sintética de base. Isso não comprova cobertura das regras,
rejeições, versões, CT-e OS (67) nem de todas as modalidades de prestação.
Consultar a NT do modelo antes de usar o resultado em diagnóstico operacional.

### 10.2 NFS-e/DPS — NT 009 v1.01

A NFS-e tem fórmula específica e transição temporal. A composição usada pelo
laboratório é, em forma resumida:

```
base = vServ − descIncond − (vCalcAjusteBCIBSCBS OU vCalcAjusteBCLocImoveis)
       − vISSQN + vAjusteBCIBSCBSComExt
       − vPIS − vCOFINS (até 2026)
base = mesma composição sem PIS/COFINS (2027 a 2032)
```

Os campos agregados de ajuste foram adicionados à extração e há cenários
independentes de teste para a vigência de 2026 e de 2027. A presença do campo
não prova que a operação tem direito ao ajuste. Regras de negócio e cálculo
final da Sefin não são reproduzidos integralmente.

### 10.3 Limites por modelo

- `cIndOp` não é validado integralmente contra a versão vigente do Anexo VII.
- A extração é parcial: não valida XSD, implantação municipal, todas as
  rejeições ou todos os regimes/documentos.
- MDF-e (58) continua fora do escopo.
- Para matriz detalhada e casos numéricos, consultar
  [`matriz-cobertura-laboratorio-fiscal.md`](./matriz-cobertura-laboratorio-fiscal.md).

## 11. Regras próprias da NFS-e (NT 009)

A DPS não é uma NF-e com outro nome e tem leiaute e regras próprios. As
verificações de presença/classificação abaixo são separadas da comparação
aritmética da base, que é apenas referência do laboratório.

> A documentação da NFS-e descreve cálculo pela Sefin nos fluxos nacionais
> aplicáveis; isso não significa que este laboratório replique integralmente
> a calculadora, nem que toda prefeitura tenha o mesmo comportamento.

Por isso, achados de presença/coerência e a divergência de base têm naturezas
distintas e não devem ser confundidos com autorização real.
`src/auditor/regras-nfse.ts`.

| ID                          | Rejeição | O que pega                                       |
| --------------------------- | -------- | ------------------------------------------------ |
| `NFSE-CINDOP-AUSENTE`       | E0855    | `cIndOp` não informado                           |
| `NFSE-CINDOP-FORMATO`       | E1235    | `cIndOp` fora dos 6 dígitos do Anexo VII         |
| `NFSE-NBS-AUSENTE`          | E0322    | grupo IBS/CBS presente sem NBS                   |
| `NFSE-IND-NAO-DETALHA`      | E0901    | `ind_gIBSCBS = 0` num CST que exige detalhamento |
| `NFSE-IND-DETALHA-INDEVIDO` | E0901    | `ind_gIBSCBS = 1` em CST 400/410/800/811/820     |
| `NFSE-DETALHE-SEM-GRUPO`    | E0958    | declarou detalhamento sem enviar `gIBSCBS`       |
| `NFSE-CST-CCLASSTRIB`       | 1024     | prefixo do cClassTrib diferente do CST           |
| `NFSE-REGIME-SN`            | E1235    | `regApIBSCBSSN` fora de 1/2/3                    |

### O mais caro: `ind_gIBSCBS` incoerente

Um emissor adaptado costuma deixar `ind_gIBSCBS` **fixo** (normalmente em 0).
Num CST 000, isso manda a Sefin não destacar nada: **o serviço é autorizado sem
IBS/CBS**. É o defeito de maior impacto financeiro da família e não gera
rejeição — só some com o tributo. A amostra `dpsDefeitosNt009` reproduz isso
junto com NBS ausente, cClassTrib com prefixo errado, `cIndOp` truncado e
`regApIBSCBSSN` inválido.

### Catálogo

Três padrões novos (`padroes.ts`, agora **13**):

| Padrão                   | Responsável         | Alcance           |
| ------------------------ | ------------------- | ----------------- |
| `PD-NFSE-DETALHAMENTO`   | emissor de XML      | todos os clientes |
| `PD-NFSE-CLASSIFICACAO`  | cadastro de produto | todos os clientes |
| `PD-NFSE-REGIME-SIMPLES` | cadastro de produto | lote              |

### Limite conhecido

Não validamos o domínio completo do `cIndOp` (Anexo VII tem centenas de
códigos) nem o vínculo NBS × cTribNac. Conferimos formato e presença — o
bastante para separar "ERP desatualizado" de "nota errada".
