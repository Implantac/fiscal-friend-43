# Auditoria técnica e matriz de lacunas

> Data da auditoria: **2026-10-14** · Commit auditado: `1497b4e` (main, 89 commits)
> Escopo: repositório `Implantac/fiscal-friend-43` antes das alterações da
> **Etapa 1** descrita ao final deste documento.

Este documento existe para separar o que o protótipo **é** do que um produto
fiscal de produção **precisa ser**. Nada aqui é estimativa otimista: cada linha
aponta arquivo, comportamento observado e critério de aceite.

---

## 1. Baseline verificado (executado, não presumido)

| Verificação | Comando | Resultado |
|---|---|---|
| Clonagem e histórico | `git clone` + `git log` | main, 89 commits, working tree limpo |
| Instalação | `npm install` | 437 pacotes; aviso `EBADENGINE`: `@tanstack/start-storage-context` exige Node ≥ 22.12.0 (sandbox com Node 20.20.2) |
| Build de produção | `npm run build` | **passou** (Vite 8 + Nitro, SSR) |
| Tipos | `npx tsc --noEmit` | **passou** |
| Lint | `npx eslint .` | **706 erros** — 100% de formatação Prettier, todos auto-corrigíveis |
| Testes automatizados | — | **não existiam** (nenhum runner, nenhum arquivo `*.test.ts`) |

**Conclusão de partida:** o repositório compila e tipa, mas não tinha nenhuma
malha de verificação automatizada. Qualquer regressão de cálculo passaria
silenciosamente.

---

## 2. O que o repositário realmente é

### 2.1 Existe e funciona

- **7 telas de módulo fiscal** (`src/routes/`): manifestação, NF-e 55, NFC-e 65,
  NFS-e, CT-e 57, CT-e OS 67, MDF-e 58 — formulários, validações de interface e
  resultados tipados.
- **Fronteira de simulação por portas** (`FiscalGateway`, `EmissaoGateway` com
  implementações `Mock`): nenhuma tela chama serviço externo direto. Este é o
  ponto arquitetural mais sólido do projeto e foi **preservado**.
- **Geração de XML e PDF** (`src/simulation/documento-saida.ts`,
  `documento-pdf.ts`) nos leiautes NF-e/NFC-e 4.00, CT-e 4.00, MDF-e 3.00 e DPS
  NFS-e 1.00, sempre com `tpAmb=2`, selo "SEM VALOR FISCAL", sem `<Signature>` e
  sem protocolo.
- **Catálogo de blueprint** (`src/blueprint/catalog*.ts`) com IDs estáveis e
  estado de confiança por entrada (Validado / Ilustrativo / Pendente).
- **Base de conhecimento** (`src/knowledge/`): campos, regras, cálculos, CST,
  cenários, academia, matriz fiscal, regressão, qualidade.
- **Diagnóstico por IA** (`src/lib/diagnostico-ia.functions.ts`): função de
  servidor; a chave vem de `process.env.LOVABLE_API_KEY` e **não** chega ao
  cliente. O prompt já proíbe inventar cStat/alíquota/leiaute.

### 2.2 Não existe (e o botão não cria)

| Capacidade | Estado real |
|---|---|
| Back-end próprio | inexistente |
| Banco de dados / migrações | inexistente |
| Autenticação, autorização, papéis | inexistente |
| Isolamento multiempresa (multi-tenant) | inexistente — há **uma** empresa fictícia fixa (`empresaSimulada`) |
| Persistência de documentos | inexistente — `localStorage` guarda apenas rascunhos da base de conhecimento (`src/knowledge/storage.ts`) |
| Integração SEFAZ / TecnoSpeed / PlugNotas | inexistente — mocks em memória |
| Certificado digital / assinatura | inexistente |
| XSDs oficiais versionados | inexistentes |
| Numeração transacional com controle de concorrência | inexistente |
| Fila/retentativa/idempotência de transmissão | inexistente |
| Testes automatizados | inexistentes (antes desta etapa) |

---

## 3. Inventário de problemas técnicos encontrados

### 3.1 Precisão monetária (crítico)

Todos os cálculos usavam `number` (IEEE 754), `Math.round(x * 100) / 100` e
`toFixed()`:

- `src/simulation/documento-saida.ts` — `r2()`, `d2()`, `d4()` e o rateio de
  frete por item (`r2((e.frete * vp) / vProd)`).
- `src/routes/nfe.tsx`, `nfse.tsx`, `cte.tsx` — `(base * percentual) / 100`.
- `src/simulation/parametros-cenario.ts` — `previaTributaria()`.
- `src/knowledge/regras.ts`, `calculos.ts`, `conferir-nfe.ts` — conferências com
  `Math.round(...)/100`.

**Risco concreto:** o rateio por item arredondado isoladamente pode fechar o
total 1 centavo diferente da soma dos itens — exatamente o que validadores
oficiais comparam. E `0.1 + 0.2 !== 0.3` em binário.

### 3.2 Alíquotas fixas como padrão silencioso (alto)

`parametrosCenario` (ICMS 12%, IPI 5%, PIS 1,65%, COFINS 7,6%, ISS 3%) era
aplicado sem que a interface exigisse nada em troca. A tela avisava, mas o
cálculo seguia o mesmo caminho de um cálculo real.

### 3.3 Heurística de CFOP (alto)

`sugerirCfop()` decide por "mesma UF / outra UF × contribuinte". Não cobre
devolução, remessa, industrialização, exportação, ST, transferência entre
estabelecimentos nem benefícios fiscais — e era apresentada como sugestão neutra.

### 3.4 Chave de acesso e número de documento (médio)

`numeroSeq()` usa `Date.now() % 999999999`; `cNF` usa `Math.random()`. São
fictícios e etiquetados como tal, mas não há controle de numeração, série por
estabelecimento nem proteção contra reuso.

### 3.5 Ausência de malha de testes (crítico para evolução)

Nenhum teste. Nenhuma forma de provar que uma alteração no motor de cálculo não
quebrou outro módulo.

### 3.6 Qualidade de engenharia (médio)

Lint vermelho (706 erros de formatação) — em CI, isso é build quebrado.

### 3.7 O que **não** foi encontrado (verificado)

- Nenhum protocolo de autorização fabricado apresentado como real: os retornos
  dizem explicitamente "protocolo fictício" / "simulado".
- Nenhuma credencial, token ou certificado versionado.
- Nenhuma chamada de rede a SEFAZ/provedor.
- O PDF tem marca d'água "SEM VALOR FISCAL - SIMULAÇÃO".

---

## 4. Matriz de lacunas

Prioridade: **P0** bloqueia produto · **P1** necessário para produção ·
**P2** importante · **P3** desejável.
Risco: **alto** (erro fiscal/segurança) · **médio** · **baixo**.

| # | Lacuna | Prio | Risco | Arquivos afetados | Critério de aceite | Dependência externa |
|---|---|---|---|---|---|---|
| L1 | Sem back-end, banco, auth e multi-tenant | P0 | alto | todo `src/routes`, `src/simulation` | CRUD de empresas/estabelecimentos com isolamento por tenant testado; login com papéis; migração versionada | **endereçada nas Etapas 2, 2.5, 2.6, 2.7 e 2.8**: isolamento, papéis, ciclo de vida, numeração, auditoria, schema com RLS, hash de senha, repositório Postgres, camada HTTP de sessão, conexão real com o banco e **rota de documento exigindo contexto e verificando papel no servidor**. Falta validar a conexão contra a instância do Lovable Cloud |
| L2 | Motor monetário em `number`/`toFixed` | P0 | alto | `documento-saida.ts`, rotas, `knowledge/*` | cálculo em decimal exato, teste de regressão com valores extremos; rateio fecha total | nenhuma — **feito na Etapa 1** |
| L3 | Sem testes automatizados | P0 | alto | repositório | runner + testes de cálculo, XML, registro de regras; `npm run verify` verde | nenhuma — **feito na Etapa 1** |
| L4 | Alíquotas de cenário aplicadas sem bloqueio | P1 | alto | `parametros-cenario.ts`, rotas | toda prévia devolve `Pendencia` bloqueante explicando o que falta | nenhuma — **feito na Etapa 1** |
| L5 | CFOP por heurística de UF | P1 | alto | `parametros-cenario.ts`, `nfe.tsx` | sugestão sempre acompanhada de pendência; decisão real vem de regra versionada | fontes oficiais de CFOP |
| L6 | Sem registro formal de regras fiscais | P1 | alto | `src/fiscal/` (novo) | regra sem fonte/vigência/teste não é utilizável em cálculo | manuais e atos oficiais |
| L7 | Sem XSD oficial versionado | P1 | alto | `src/simulation/documento-saida.ts` | XML validado contra XSD da versão antes de qualquer transmissão | pacotes XSD oficiais |
| L8 | Sem assinatura digital | P1 | alto | idem | assinatura no back-end com chave protegida; XML original preservado | certificado + credenciamento |
| L9 | Sem numeração transacional/idempotência | P1 | médio | `src/fiscal/numeracao.ts` | numeração por série/estabelecimento à prova de concorrência; retentativa não duplica | banco transacional — **endereçada na Etapa 2** com implementação em memória testada (50 reservas concorrentes → números únicos); falta a versão transacional em banco |
| L10 | Sem máquina de estados do documento | P1 | médio | `src/fiscal/ciclo-vida.ts` | transições inválidas bloqueadas; histórico imutável | — **endereçada na Etapa 2** |
| L11 | Sem importação/conferência de XML recebido | P2 | médio | `conferir-xml.tsx`, `conferir-nfe.ts` | parser validado (não regex), detecção de duplicidade, relatório de divergências | manuais de leiaute |
| L12 | Sem cobertura NFS-e por município | P2 | médio | `nfse.tsx` | matriz município × provedor implementada e testada | documentação de cada município |
| L13 | Sem EFD/obrigações acessórias | P3 | médio | — | matriz de cobertura documento a documento | SPED/CONFAZ |
| L14 | Sem observabilidade, backup, LGPD | P2 | alto | infraestrutura | logs sem segredo, métricas, alertas, política de retenção | decisão de hospedagem — **parcialmente endereçada na Etapa 2**: trilha de auditoria append-only com sanitização de credenciais; faltam logs estruturados, métricas, backup e retenção |
| L15 | Node ≥ 22.12.0 exigido por dependência | P3 | baixo | `package.json` | CI fixa Node 22 | nenhuma |
| L16 | Diagnóstico por IA sem teste de guardrail | P2 | médio | `diagnostico-ia.functions.ts` | suite que falha se o modelo citar cStat/alíquota fora da base | chave de API |

---

## 5. Arquitetura proposta (evolução, não reconstrução)

```
src/
  domain/        modelos internos + Pendencia (novo)
  fiscal/        registro de regras versionadas (novo)  <- núcleo
  lib/money.ts   motor monetário exato (novo)
  simulation/    gateways, cadastros fictícios, geração XML/PDF  (existente, evoluído)
  blueprint/     catálogo de metadados + Modo Desenvolvedor       (existente)
  knowledge/     base técnica verificável                       (existente)
  routes/        telas                                          (existente)
```

Regra de fronteira mantida: **a tela nunca decide regra fiscal**. Ela coleta,
valida usabilidade e apresenta. Cálculo e regra vivem em `fiscal/` e, na fase
real, no back-end — atrás das mesmas portas (`FiscalGateway`, `EmissaoGateway`).

---

## 6. Etapa 1 — o que foi implementado, testado e comprovado

### 6.1 Entregue nesta etapa

| Item | Arquivo | Situação |
|---|---|---|
| Motor monetário exato (`bigint`, sem float, 4 modos de arredondamento, rateio por maior resto, valor unitário, parsing pt-BR/científico) | `src/lib/money.ts` | implementado + 27 testes |
| Modelo de pendência (bloqueante/informativa) com pendências canônicas | `src/domain/pendencia.ts` | implementado + testado |
| Registro de regras fiscais com fonte, vigência, versão, estado e ciclo de vida; recusa regra sem fonte/teste | `src/fiscal/regras.ts` | implementado + 12 testes |
| Prévia tributária e sugestão de CFOP agora devolvem pendências explícitas | `src/simulation/parametros-cenario.ts` | implementado + 9 testes |
| XML (NF-e/NFC-e/CT-e/CT-e OS/MDF-e/DPS) calculado em decimal exato; rateio de frete fecha o total | `src/simulation/documento-saida.ts` | implementado + 14 testes |
| Telas usam o cálculo exato e exibem a pendência | `routes/nfe.tsx`, `nfse.tsx`, `cte.tsx` | implementado |
| Runner de testes isolado | `vitest.config.ts` | implementado |
| Scripts `test`, `test:watch`, `typecheck`, `verify` | `package.json` | implementado |
| Exemplo de variáveis de ambiente sem segredos | `.env.example` | implementado |
| Lint corrigido (706 → 0 erros) | repositório | implementado |
| `vite.config.ts`: liberação de host para dev e preview | `vite.config.ts` | implementado |

### 6.2 Bugs reais encontrados **pelos testes** durante a implementação

1. **Rateio com fator de escala errado** produzia valores 100× maiores que o
   rateado (`ratear(40, [300, 100])` devolvia 1020,00 em vez de 30,00).
2. **Notação científica negativa** (`1.5e-2`) era expandida multiplicando em
   vez de dividir (devolvia 1,5 em vez de 0,015).
3. **Parsing pt-BR com cifrão** ("R$ 1.234,56") era rejeitado.
4. **Quantidade tratada como valor monetário**: `deNumero(3) × deNumero(10,33)`
   gerava `vProd` 100× maior no XML (3620,00 em vez de 36,20) — corrigido com
   `multiplicarDecimalPorMoney()`.
5. **`aplicarPercentual` com `number`** passava `Money` (centavos) como se fosse
   escalonado, corrompendo o cálculo.

Os itens 1, 2 e 4 teriam produzido documentos fiscais com totais errados em
produção. É a demonstração prática de por que a malha de testes é pré-requisito
e não acessório.

### 6.3 Evidência de execução

```
npm run typecheck   -> 0 erros
npm run lint        -> 0 erros (10 avisos de react-refresh, pré-existentes)
npm run test        -> 4 arquivos, 62 testes, 62 passaram
npm run build       -> build de produção SSR concluído
```

### 6.4 O que **não** foi feito nesta etapa (e por quê)

- Nenhuma integração real com SEFAZ/provedor: depende de credenciamento,
  certificado e documentação oficial contratada. Implementar sem isso seria
  fabricar endpoints — proibido pelo escopo.
- Nenhum back-end/banco/auth: é a Etapa 2 e exige decisão de hospedagem.
- Nenhuma alíquota "real" foi introduzida: nenhuma fonte oficial foi consultada.
  O registro de regras começa **vazio de regras validadas**, e o motor se recusa
  a aplicar regra não catalogada.

---

## 7. Próximas etapas (ordem de execução)

1. **Etapa 2 — Fundação:** back-end + banco + migrações, autenticação, papéis,
   isolamento multi-tenant, persistência transacional de documentos e eventos.
2. **Etapa 3 — Motor fiscal:** cadastro de regras com fonte oficial, cálculos
   determinísticos por modelo/UF/operação, casos de referência e regressão.
3. **Etapa 4 — Documentos:** XSDs oficiais versionados, validação estrutural +
   semântica, assinatura, fluxo de pré-validação.
4. **Etapa 5 — Integrações:** adaptadores por documento/UF/provedor, separação
   homologação/produção, tratamento de timeout e duplicidade.
5. **Etapa 6 — Governança:** monitoramento legislativo controlado, cobertura
   documental, relatórios de conformidade.
6. **Etapa 7 — Liberação:** segurança, recuperação, matriz real de cobertura.

Critério de conclusão de cada etapa: `npm run verify` verde + cenários manuais
de `docs/test-scenarios.md` replicados + matriz de lacunas atualizada.


---

## 8. Notas de ambiente (para quem for rodar)

1. **Gerenciador de pacotes:** a fonte da verdade hoje é **npm**
   (`package-lock.json` versionado — a Vercel instala com ele, e o `npm ci`
   reproduz o build). O `bun.lock` continua no repo **dessincronizado** desde a
   Etapa 2.5 (sem `pg`, `pg-mem`, `@types/pg`): ou regenere com `bun install`
   onde houver bun, ou remova o `bun.lock` para eliminar a ambiguidade — ter
   dois lockfiles, um deles velho, é como ter duas respostas para "de que versão
   é esta dependência?". *(Este parágrafo corrige a versão anterior, que dizia
   que o `package-lock.json` tinha sido removido — ele foi reintroduzido no
   commit `95323e1` justamente porque a Vercel precisa de resolução estável.)*
2. **Node:** `@tanstack/start-storage-context` exige Node ≥ 22.12.0. O build
   passou em Node 20.20.2, mas a CI deve fixar Node 22.
3. **`npm run preview`:** o bundle nitro é gerado em `.output/`, enquanto o
   plugin de preview do TanStack Start procura `dist/server/server.js`. Isso é
   uma limitação **pré-existente** do scaffold e não foi introduzida por esta
   etapa. Para validar a aplicação em execução use `npm run dev` (verificado:
   todas as 10 rotas respondem 200).
4. **Preview externo:** foi necessário liberar `server.allowedHosts` e
   `preview.allowedHosts` em `vite.config.ts`, porque o proxy de preview usa um
   host próprio e o Vite bloqueia por padrão (403).


---

## 9. Etapa 2 — Fundação de produção (entregue em 2026-10-14)

### 9.1 Implementado

| Módulo | Conteúdo | Testes |
|---|---|---|
| `src/fiscal/tenancy.ts` | Tenant/Empresa/Estabelecimento/Certificado; validação estrutural de CNPJ e CPF; `assertMesmoTenant`, `filtrarPorTenant`; `verificarHabilitacaoTecnica` | 14 |
| `src/fiscal/seguranca.ts` | 5 papéis, 11 permissões, `ContextoUsuario`, `assertAutorizado` (permissão + tenant + estabelecimento), separação de funções | 11 |
| `src/fiscal/ciclo-vida.ts` | 11 estados, tabela de transições por família, regras de integridade (`autorizado` exige protocolo oficial, `rejeitado` exige cStat, `transmitido` exige idempotência), histórico congelado | 15 |
| `src/fiscal/numeracao.ts` | reserva sequencial atômica, idempotência obrigatória, inutilização com justificativa | 11 |
| `src/fiscal/auditoria.ts` | porta append-only, implementação congelada, sanitização de credenciais/CPF/PEM | (em persistencia.test) |
| `src/fiscal/persistencia.ts` | portas + unidade de trabalho em memória com staging, commit, rollback e concorrência otimista | 12 |

Documentação: `docs/modelo-dados.md`, `docs/seguranca-multiempresa.md`.

### 9.2 Evidência

```
npm run verify -> typecheck 0 erros | lint 0 erros
npm run test   -> 6 arquivos em src/fiscal, 75 testes, 75 passaram
```

### 9.3 Decisões de arquitetura (reversíveis)

1. **Não foi criado um segundo backend.** O repositório já executa funções de
   servidor (TanStack Start); o domínio fiscal entra como camada independente de
   framework, chamável por essas funções.
2. **Persistência em memória com porta estável.** Não há banco provisionado;
   inventar conexão fictícia seria justamente o que o produto proíbe.
3. **Autorização como contrato, não como tela.** Login/sessão ficam para a
   Etapa 2.5, mas a regra de acesso já está definida e testada.

### 9.5 Etapa 2.5 — entregue em 2026-10-14

| Item | Arquivo | Situação |
|---|---|---|
| Schema Postgres com RLS, constraints e triggers de imutabilidade | `db/migrations/001_fundacao.sql` | implementado |
| Hash de senha (PBKDF2, 210k iterações), comparação em tempo constante, token de sessão com hash, bloqueio progressivo | `src/fiscal/autenticacao.ts` | implementado + 14 testes |
| Repositório Postgres das portas do domínio, numeração atômica em uma instrução, zero interpolação de SQL | `src/fiscal/persistencia-postgres.ts` | implementado + 15 testes |
| Regra de lint que impede importação de módulo de servidor pelo cliente | `eslint.config.js` | implementado e verificado |
| Documentação de banco e deploy | `docs/banco-de-dados.md` | implementado |

Evidência: `npm run test` com **154 testes** em 11 arquivos e `npm run build`
concluído. **Correção de registro:** o relatório da Etapa 2.5 afirmou
"typecheck 0 erros" — isso estava **incorreto**. Ao rodar `npm run typecheck` na
Etapa 2.6 apareceram 4 erros residuais da Etapa 2.5 (colunas `de`/`ate` não
renomeadas em `persistencia-postgres.ts` e tipos errados do `pg-mem` em
`schema.test.ts`). Corrigidos na Etapa 2.6; o typecheck agora passa com 0 erros.
A lição fica registrada: `vitest` não checa tipos, então "testes verdes" não é
evidência de typecheck.

Decisão de hospedagem **não** foi informada; o schema é Postgres genérico e a
conexão entra por injeção de dependência, então trocar de provedor de banco não
altera o domínio.

### 9.6 Etapa 2.6 — camada HTTP de autenticação (entregue em 2026-10-14)

| Item | Arquivo | Situação |
|---|---|---|
| Portas de usuário/sessão (sem senha ou token em texto) | `src/fiscal/servidor/portas-servidor.ts` | implementado |
| Lógica de login, resolução de contexto, logout, criação de usuário — sem framework e sem HTTP | `src/fiscal/servidor/sessao.ts` | implementado + 18 testes |
| Repositório em memória (dev/teste), recusado em produção | `src/fiscal/servidor/repositorios-memoria.ts` | implementado |
| Repositório Postgres real (`usuarios`/`sessoes`), zero interpolação, hash no formato validado | `src/fiscal/servidor/repositorios-postgres.ts` | implementado + 8 testes |
| Server functions `iniciarSessao`/`encerrarSessao`/`sessaoAtual`/`exigirContexto` | `src/fiscal/servidor/sessao.functions.ts` | implementado |
| Cookie HttpOnly/SameSite/Secure/Max-Age isolado do resto | `src/fiscal/servidor/http-cookies.ts` | implementado |
| Tela de login com aviso explícito do que a sessão não faz | `src/routes/entrar.tsx` | implementado |
| Auditoria de sessão (`sessao.iniciada/encerrada/falha`) | `src/fiscal/auditoria.ts` | implementado |
| Variáveis `FISCAL_PERSISTENCIA` e `DEV_AUTH_*` | `.env.example` | implementado |

**Evidência por execução** (servidor de desenvolvimento real, HTTP):

```
POST /_serverFn/<iniciarSessao>  credencial correta
  -> 200 + set-cookie: ff_sessao=<token opaco>; Max-Age=3600; Path=/;
     HttpOnly; SameSite=Lax

GET  /_serverFn/<sessaoAtual>    com cookie        -> {autenticado:true, contexto:{...}}
GET  /_serverFn/<sessaoAtual>    sem cookie        -> {autenticado:false}
POST /_serverFn/<encerrarSessao>                   -> {ok:true}
GET  /_serverFn/<sessaoAtual>    apos logout       -> {autenticado:false}

4 senhas erradas  -> "E-mail ou senha inválidos."
5a senha errada   -> "Conta temporariamente bloqueada ... 900 segundo(s)."
senha correta depois do bloqueio -> continua bloqueado
e-mail inexistente -> "E-mail ou senha inválidos."  (mensagem identica)
```

**Restrição do framework, descoberta e contornada.** O plugin
`import-protection` do TanStack Start nega o especificador
`@tanstack/react-start/server` no ambiente cliente; um import estático desse
módulo em qualquer arquivo alcançável a partir de uma rota **quebra o build**
(renomear o arquivo para `.functions.ts` não resolve). O acesso a
cookie/request ficou em `http-cookies.ts`, carregado por `import()` dinâmico
dentro dos `handler()`. Confirmado no artefato: `grep` em
`.output/public/assets` não encontra PBKDF2, `ff_sessao`, `deriveBits` nem as
mensagens de erro da sessão (a única ocorrência de "PBKDF2-SHA256" é o texto
descritivo da própria tela de login).

**Erro real encontrado pelos testes HTTP:** a criação do usuário de
desenvolvimento era *fire-and-forget* e perdia a corrida com o primeiro login,
que era negado sem motivo aparente. Corrigido tornando o seed uma promessa
única, aguardada no handler.

### 9.7 Relatório de fim de etapa — 2.6 (modelo obrigatório)

**Arquivos alterados.** `src/fiscal/servidor/{portas-servidor,sessao,repositorios-memoria,repositorios-postgres,sessao.functions,http-cookies}.ts`
(+ os três de teste), `src/fiscal/servidor/sessao.test.ts`,
`src/routes/entrar.tsx`, `src/routeTree.gen.ts`, `src/fiscal/{auditoria,autenticacao,persistencia-postgres}.ts`,
`src/fiscal/schema.test.ts`, `eslint.config.js`, `.env.example`, `README.md`,
`CHANGELOG.md`, `db/migrations/001_fundacao.sql` e `docs/{banco-de-dados,seguranca-multiempresa,auditoria-tecnica}.md`.

**Implementado.** Portas de usuário e sessão que nunca expõem senha nem token em
texto; lógica de login/logout/resolução de contexto sem framework e sem HTTP;
repositório em memória recusado em produção; repositório Postgres real com zero
interpolação de SQL; server functions com cookie HttpOnly; tela de login que diz
o que a sessão **não** faz; auditoria de sessão.

**Corrigido.** O seed do usuário de desenvolvimento era *fire-and-forget* e
perdia a corrida com o primeiro login (encontrado pelos testes HTTP, não pela
leitura): virou promessa única aguardada no handler.

**Testes.** 195 → **217**, sem regressão. Inclui execução real do servidor de
desenvolvimento por HTTP (evidência em §9.6).

**Regras fiscais e fontes.** Nenhuma. Nenhuma fonte oficial foi consultada nesta
etapa; nenhuma alíquota, CST ou código foi criado ou alterado.

**Integrações reais x simuladas.** Nenhuma integração fiscal. Toda a comunicação
foi local (HTTP do próprio servidor de desenvolvimento).

**Homologações pendentes.** Nenhuma aberta por esta etapa além das já listadas
em §9.11.

**Limitações conhecidas.** Nenhuma rota de documento exige contexto ainda;
bloqueio é por conta, sem MFA nem limite por IP; sem conexão de banco real.

**Próximas prioridades.** Conectar o banco e permitir que o sistema decida onde
persistir (Etapa 2.7).

### 9.8 Etapa 2.7 — conexão Postgres e a decisão de hospedagem (2026-10-14)

O usuário informou que **o projeto roda no Lovable Cloud**, cujo backend é
Supabase (Postgres gerenciado). Isso fechou a decisão de hospedagem que estava em
aberto desde a Etapa 2.

| Item | Arquivo | Situação |
|---|---|---|
| `SqlExecutor` concreto com `pg`: pool, `query`, `emTransacao` com BEGIN/COMMIT/ROLLBACK | `src/fiscal/servidor/conexao-postgres.ts` | implementado + 9 testes (pool falso) |
| Decisão de persistência como função pura (`auto`/`postgres`/`memoria`) | `src/fiscal/servidor/ambiente.ts` | implementado + 10 testes |
| Repositórios Postgres ligados à conexão real | `src/fiscal/servidor/sessao.functions.ts` | implementado |
| Driver `pg` + `@types/pg` | `package.json` | adicionado |

**Dois problemas reais encontrados ao conectar, ambos corrigidos:**

1. **A política de RLS de `sessoes` quebraria o login.** Ela era
   `tenant_id = tenant_atual()` pura. O token de sessão é a credencial e o tenant
   só é conhecido *depois* de a sessão ser encontrada — a consulta devolveria zero
   linhas, em produção, sem erro. A política foi dividida em leitura (sem contexto
   de tenant, porque o hash do token é SHA-256 de 256 bits e conhecer a linha não
   concede uso da sessão) e escrita (com contexto de tenant, porque revogar
   sessão de outro tenant é o dano concreto). Consequência: toda escrita passou a
   receber `tenantId` explícito e a rodar dentro de `emTransacao`.

2. **`SET LOCAL` não aceita parâmetro vinculado.** `SET LOCAL app.tenant_id = $1`
   é inválido no Postgres, e a saída ingênua seria concatenar o tenant no texto
   do SQL — exatamente o que a camada de persistência promete não fazer. A forma
   correta é `set_config('app.tenant_id', $1, true)`, que dá escopo de transação
   e sobrevive ao pooler do Supabase em modo transação.

**Decisão de arquitetura:** a conexão é feita como o role `postgres`, **não** como
`service_role`. `service_role` tem `BYPASSRLS` e ignoraria por completo o
isolamento por tenant do migration 001; o role `postgres` respeita RLS, e o
migration usa `FORCE ROW LEVEL SECURITY`, que sujeita até o dono da tabela à
política. A chave secreta do Supabase portanto não entra neste projeto.

**Evidência:** typecheck 0 erros · lint 0 erros · **217 testes em 16 arquivos**
(+22 nesta etapa) · `npm run build` ok · `grep` no artefato confirma que
`.output/public/assets` não contém o driver `pg`, `set_config`, `ff_sessao` nem a
lógica de sessão (as duas ocorrências de "PBKDF2" são texto descritivo da tela).

**Não provado:** nenhuma consulta real contra um Postgres. O executor foi testado
com pool falso; SSL, pooler, latência e a política de RLS de `sessoes` seguem não
verificados porque nenhuma instância existe neste ambiente.

### 9.9 Etapa 2.8 — documentos fiscais reais atrás de autenticação (2026-10-14)

| Item | Arquivo | Situação |
|---|---|---|
| Serviço de ciclo de vida (criar/listar/transicionar), sem framework | `src/fiscal/servidor/documento.ts` | implementado + 19 testes |
| Server functions com `exigirContexto()` em todas | `src/fiscal/servidor/documento.functions.ts` | implementado |
| Tela real de documentos | `src/routes/documentos.tsx` | implementado |
| Estrutura dev (tenant/empresa/estabelecimento) | `src/fiscal/servidor/estrutura-dev.ts` | implementado |
| Singletons em `globalThis` | `src/fiscal/servidor/registro.ts` | implementado + 4 testes |
| `valor_total_centavos` + motor monetário na entidade | `db/migrations/002_valor_documento.sql`, `src/fiscal/ciclo-vida.ts` | implementado |

**Três bugs reais encontrados ao ligar as peças, todos corrigidos:**

1. **O tenant de desenvolvimento não era UUID.** `garantirUsuarioDev` passava a
   string `"tenant-dev"`. No caminho Postgres isso quebra em dois lugares —
   `set_config('app.tenant_id', …)` faz `NULLIF(…)::UUID` e lança, e a chave
   estrangeira de `tenants` rejeita a linha. Só o caminho em memória
   "funcionava", que é justamente o que os testes não cobriam. Agora o
   identificador é derivado por `uuidDeterministico`, com bits de versão (4) e
   variante (RFC 4122) fixados.

2. **Em dev, login e consulta usavam repositórios diferentes.** O plugin do
   framework carrega módulos de server function com sufixo de query
   (`?tss-serverfn-split`) — uma instância de módulo distinta da que as rotas
   importam. Um `let` de módulo dividia os repositórios em memória em dois:
   `POST iniciarSessao` gravava a sessão em um, e `exigirContexto()`, chamado
   de dentro de `documento.functions.ts`, consultava o outro. Sintoma observado
   em execução real: `"Sessão inválida ou expirada"` um milissegundo depois de
   um login com HTTP 200. Os singletons passaram a viver em `globalThis`, com
   teste de regressão que reimporta o módulo.

3. **`revogar`/`revogarTodasDoUsuario` ligavam `$1` sem usá-lo.** O SQL filtrava
   só por `id`/`usuario_id` e confiava na RLS para o tenant. Agora o tenant
   aparece no `WHERE` também.

**Decisão de arquitetura — o que a tela de documentos não pode fazer.**
`autorizado`, `transmitido`, `rejeitado`, `pendente_consulta`,
`cancelado_ou_encerrado`, `indisponivel_ou_contingencia`, `assinado`,
`xml_validado` e `documento_gerado` são inalcançáveis pelo serviço. Todos
dependem de algo que não existe ainda — XSD oficial, certificado A1/A3,
transmissão ao SEFAZ — e oferecer o botão seria convidar o operador a marcar,
com as próprias mãos, um documento como autorizado sem que nenhum fisco tenha
dito isso. Cada estado recusado vem com o motivo, e a recusa acontece **antes**
de qualquer consulta ao banco (há teste que conta as consultas).

**Evidência por execução** (servidor de desenvolvimento real, HTTP):

```
GET  listarDocumentos  SEM cookie          -> {ok:false,"Sessão inválida ou expirada."}
GET  listarDocumentos  cookie forjado      -> {ok:false,"Sessão inválida ou expirada."}
POST criarDocumento    SEM cookie          -> {ok:false,"Sessão inválida ou expirada."}
GET  listarDocumentos  com cookie          -> {ok:true, documentos:[], memoria:true}
POST criarDocumento    com cookie          -> nfe55 55/1/1, "simulacao",
                                              12345 centavos -> "R$ 123,45"
POST criarDocumento    MESMA idempotência  -> MESMO documento, nenhum número novo
POST avancarDocumento                     -> "pre_validacao", evento ev-1
POST avancarDocumento para "autorizado"    -> RECUSADO pelo validador
```

**Não provado:** nenhuma consulta real contra um Postgres. Todo o smoke test
acima rodou no caminho em memória; o executor segue testado com pool falso.

### 9.10 Relatório de fim de etapa — 2.8 (modelo obrigatório)

**Arquivos alterados.** Novos: `src/fiscal/servidor/{documento,documento.functions,estrutura-dev,registro}.ts`
e os três de teste, `db/migrations/002_valor_documento.sql`, `src/routes/documentos.tsx`.
Modificados: `src/fiscal/ciclo-vida.ts`, `src/fiscal/persistencia-postgres.ts`,
`src/fiscal/servidor/{portas-servidor,sessao,repositorios-memoria,repositorios-postgres,sessao.functions}.ts`,
`src/fiscal/servidor/{sessao,repositorios-postgres}.test.ts`,
`src/fiscal/{schema,persistencia,persistencia-postgres,ciclo-vida}.test.ts`,
`src/routes/entrar.tsx`, `src/components/layout/Sidebar.tsx`, `.env.example`,
`CHANGELOG.md` e este documento.

**Implementado.** Serviço de ciclo de vida framework-agnóstico; server functions
todas começando em `exigirContexto()`; DTO de saída (o domínio não atravessa o
HTTP); tela real de documentos com estados, motivos de bloqueio e valor
formatado a partir do inteiro exato; valor monetário persistido em centavos;
estrutura de desenvolvimento; singletons em `globalThis`.

**Corrigido.** (1) tenant de desenvolvimento que não era UUID e quebrava o
caminho Postgres em dois lugares; (2) login e consulta usando repositórios em
memória diferentes por causa da duplicação de módulos em dev; (3) `$1` ligado e
não usado nas queries de revogação de sessão.

**Testes.** 217 → **246**, sem regressão. Inclui execução real do servidor de
desenvolvimento por HTTP (evidência em §9.9).

**Regras fiscais e fontes.** Nenhuma. Nenhuma fonte oficial foi consultada;
nenhuma alíquota, CST ou código foi criado ou alterado. A migração 002 não
introduz regra tributária — introduz unidade de medida.

**Integrações reais x simuladas.** Nenhuma integração fiscal. A persistência é
código real com **execução não verificada contra Postgres**: todo o smoke test
rodou no caminho em memória.

**Homologações pendentes.** Aplicar as migrações 001 e 002 na instância do
Lovable Cloud e repetir o smoke test com `SUPABASE_DB_URL` definido; confirmar
que `emTransacao` + `set_config` comportam-se como o teste com pool finto
afirma; confirmar que as chaves estrangeiras de empresa/estabelecimento são
satisfeitas pelo arranque de desenvolvimento.

**Limitações conhecidas.** Sem conexão validada; sem cadastro de empresa e
estabelecimento em produção; simuladores de emissão continuam fora de
`exigirContexto()`; nenhum estado além de `pre_validacao` é alcançável;
`bun.lock` dessincronizado.

**Próximas prioridades.** Validação da conexão real contra o Lovable Cloud
(aplicar migração e repetir o smoke test com banco), e início da Etapa 3:
motor de regras versionado com rastreabilidade até fonte oficial.

### 9.11 Pendente

- validar a conexão contra a instância do Lovable Cloud (aplicar as migrações
  001 e 002 e exercitar login/criação de documento de verdade);
- levar as telas de emissão (NF-e, CT-e, MDF-e…) a `exigirContexto()` — hoje
  `/documentos` exige, os simuladores não;
- cadastro de empresa e estabelecimento em produção (hoje só existe o arranque
  de desenvolvimento, e sem ele a criação de documento é recusada);
- MFA e rate limiting por IP (hoje o bloqueio é por conta);
- regenerar `bun.lock` (`bun install`) — está dessincronizado desde a Etapa 2.5
  e agora tem 24 pacotes a mais que `package.json` (a Etapa 2.9 os removeu do
  `package.json`, mas o lock não pôde ser regenerado: este ambiente não tem
  `bun`);
- backup, retenção, TLS e criptografia em repouso (Etapa 7).

### 9.12 Etapa 2.9 — enxugamento de portfólio (2026-10-15)

Análise completa em `docs/analise-portfolio-modulos.md`. O usuário escolheu o
caminho **B**: cortar o morto e reorganizar a navegação.

| Item | Situação |
|---|---|
| Matriz de cobertura por modelo (`src/knowledge/cobertura.ts`) | implementado + 9 testes |
| Página `/cobertura` (`src/routes/cobertura.tsx`) | implementado |
| 24 dependências de produção removidas (55 → 31) | verificado: zero imports |
| 27 componentes de `src/components/ui/` removidos | verificado: zero imports |
| Seções Engenharia e Simuladores atrás do Modo Desenvolvedor | implementado |
| Seção Suporte (cstat, conferir-xml, diagnostico-ia) sempre visível | implementado |
| Fusão das 6 telas de emissão em 1 simulador | **não executado** — ver abaixo |

**Correção de um número que autorizaria a mudança errada.** A primeira versão
da análise afirmava ~1.900 LOC duplicadas entre as 6 telas de emissão. O número
vinha de um diff que removia caracteres alfabéticos e portanto contava
fechamentos de JSX como linhas idênticas. Medindo direito: 73–125 linhas em
comum entre pares, 69 no núcleo das seis (~44 sendo fechamentos e pontuação).
A duplicação real é ~400 linhas de cromo compartilhado. **A fusão foi
abandonada** porque destruiria campos fiscalmente distintos em troca de ~15%
das linhas.

**Decisão de UX equivalente:** em vez de fundir, as 6 telas saíram do menu
principal e passaram a ser alcançadas por `/cobertura`, que declara capacidade
por capacidade o que cada modelo faz de verdade. O menu principal deixou de
prometer seis emissões. Nenhuma rota foi apagada — as 22 respondem HTTP 200.

**Risco residual.** O gate de navegação foi verificado por SSR (dev desligado =
seções ausentes do HTML servido), mas **não foi verificado em navegador real**:
o comportamento de ligar o Modo Desenvolvedor e ver as seções aparecerem é
inferido do código, não observado.

### 9.13 Relatório de fim de etapa — 2.9 (modelo obrigatório)

**Arquivos alterados.** Removidos: 27 arquivos em `src/components/ui/` e 24
entradas em `package.json`. Novos: `src/knowledge/cobertura.ts`,
`src/knowledge/cobertura.test.ts`, `src/routes/cobertura.tsx`. Alterados:
`src/components/layout/Sidebar.tsx` (seções condicionadas a `devMode`),
`src/routeTree.gen.ts` (regenerado pelo plugin), `CHANGELOG.md`,
`docs/auditoria-tecnica.md`, `docs/analise-portfolio-modulos.md`.

**O que foi implementado.** Matriz de cobertura por modelo com três níveis de
maturidade, testada para não poder mentir; página que a apresenta; remoção
verificada de 24 dependências e 27 componentes sem uso; navegação reorganizada
com duas seções atrás do Modo Desenvolvedor.

**O que foi corrigido.** Um número errado na própria análise que autorizaria a
mudança. A fusão das telas foi abandonada depois de medir.

**Testes executados e resultado.** `tsc --noEmit` 0 erros; `eslint` 0 erros e 6
warnings `react-refresh` pré-existentes (eram 10, 4 estavam nos componentes
removidos); `vitest` **255 testes em 19 arquivos**, todos passando; `vite build`
exit 0 com bundle de cliente limpo de `createPool`, `node:net`, `node:tls`,
`set_config`, `ff_sessao`, `valor_total_centavos` e `INSERT INTO`; fumaça HTTP
do fluxo autenticado real 8/8 passos verdes.

**Regras fiscais e fontes.** Nenhuma nova. Nenhuma fonte oficial consultada.

**Integrações reais x simuladas.** Nenhuma integração fiscal. Nenhuma mudança
nessa frente.

**Homologações pendentes.** Regenerar `bun.lock`; verificar em navegador real
que ligar o Modo Desenvolvedor revela as seções Engenharia e Simuladores;
confirmar que os 24 pacotes removidos não são dependência transitiva exigida
por algum dos 31 restantes (a remoção foi validada por imports, não por
resolução de dependências).

**Limitações conhecidas.** `node_modules` foi reinstalado com `npm install`
neste ambiente, que declara bun. Nenhuma conexão com Postgres real. Nenhum
documento autorizado por serviço fiscal. A fusão das telas de simulação e a
extração do cromo compartilhado continuam pendentes.

**Próximas prioridades.** Extrair o cromo compartilhado das 6 telas de emissão
(`head.meta`, par `ExportarDocumento`/`ResultadoAlert`, grid) em um componente
reutilizável — ~400 linhas, risco baixo, sem tocar nos campos fiscais; e
retomar a validação contra Postgres real, que continua sendo o elo não provado.


### 9.14 Etapa 2.10 — validação contra Postgres real (2026-10-15)

**Não foi executada.** Este ambiente não tem Postgres, `psql` nem Docker. O que
existe agora é a validação **executável**, integrada ao gate.

| Item | Situação |
|---|---|
| Planejador de migrações (ordenação, checksum, divergência, órfãs) | `src/fiscal/servidor/migracoes.ts` + 23 testes |
| Nove verificações contra Postgres real (C1–C9) | `src/fiscal/servidor/validacao-postgres.test.ts` |
| Runbook com critérios de falsificação | `docs/validacao-postgres.md` |
| Execução contra instância real | **pendente** |

**Defeito real encontrado pelos testes novos.** `planejar()` preservava a ordem
do array recebido. Um chamador que passasse a lista fora de ordem aplicaria
`002` antes de `001` — silencioso, e só apareceria em produção. Agora reordena
internamente. Pegado por um teste que passava a lista deliberadamente invertida.

**Como executar (um comando):**

```bash
DATABASE_URL='postgres://postgres:<senha>@<host>:5432/postgres' \
  npx vitest run src/fiscal/servidor/validacao-postgres.test.ts
```

Para aplicar as migrações, ligar o opt-in `VALIDAR_APLICAR_MIGRACOES=1`. Sem
`DATABASE_URL`, a suíte é pulada e diz por quê — 13 verificações aparecem como
`skipped` no gate.

**A verificação que decide se o produto é o que diz ser é a C4:** com contexto
do tenant A, `SELECT` em `empresas` precisa devolver **só** a linha de A, e sem
contexto, **zero** linhas. Se ela falhar, nada do resto compensa.

**O que continua não provado, mesmo depois que tudo passar:** credenciamento,
certificado digital e homologação (nenhum documento foi autorizado por serviço
fiscal em nenhum ambiente); comportamento do pooler do Supabase em modo
transação sob concorrência; SSL de verdade; backup, restauração, retenção e
criptografia em repouso; desempenho.

### 9.15 Relatório de fim de etapa — 2.10 (modelo obrigatório)

**Arquivos alterados.** Novos: `src/fiscal/servidor/migracoes.ts`,
`src/fiscal/servidor/migracoes.test.ts`,
`src/fiscal/servidor/validacao-postgres.test.ts`, `docs/validacao-postgres.md`.
Alterados: `CHANGELOG.md`, `docs/auditoria-tecnica.md`.

**O que foi implementado.** Planejador de migrações testado e uma suíte de nove
verificações que só roda contra Postgres real, mais o runbook que diz o que cada
uma prova e o que a derrubaria.

**O que foi corrigido.** `planejar()` confiava na ordem de quem chama.

**Testes executados e resultado.** `tsc --noEmit` 0 erros; `eslint` 0 erros e 6
warnings `react-refresh` pré-existentes; `vitest` **279 passando, 13 pulados**
(21 arquivos) — os 13 pulados são as verificações que exigem `DATABASE_URL`;
`vite build` exit 0 com bundle de cliente limpo.

**Regras fiscais e fontes.** Nenhuma. Nenhuma fonte oficial consultada.

**Integrações reais x simuladas.** Nenhuma integração fiscal. A validação contra
Postgres é o que estaria sendo testado aqui, e ela **não rodou**.

**Homologações pendentes.** Rodar a suíte contra a instância do Lovable Cloud
com o role `postgres`; confirmar que a C4 (isolamento real) passa; aplicar as
migrações 001/002 com o opt-in; verificar o comportamento do pooler em modo
transação.

**Limitações conhecidas.** Sem instância para validar. A suíte foi escrita mas
nunca executada contra Postgres — ela pode ter erro de sintaxe SQL ou de
pressuposto que só apareça na primeira execução real. Isso está dito aqui para
que ninguém trate o gate verde como evidência de banco validado.

**Próximas prioridades.** Rodar a validação. Enquanto a C4 não rodar, a
afirmação "multi-tenant com RLS forçada" é um **desenho**, não uma propriedade
verificada do sistema.

> **Atualização (2026-12-14):** resolvido — a suíte roda contra Postgres real
> no CI (job `postgres` de `.github/workflows/ci.yml`, verde desde o commit
> `4685145`) e localmente (13 passed | 3 skipped, duas execuções, banco limpo).
> C4 e demais verificações observadas contra instância real. As
> "homologações pendentes" do Lovable Cloud (pooler em modo transação)
> continuam em aberto.

### 9.16 Etapa 2.11 — o login que quebraria sob RLS (2026-10-15)

Encontado ao revisar o código da validação da Etapa 2.10, não por teste.

| Item | Situação |
|---|---|
| `buscarPorTokenHash` com `JOIN usuarios` | **corrigido** — JOIN removido |
| `SessaoInterna.papel` (papel velho na sessão) | **corrigido** — campo removido |
| Executor que emula a RLS (`SqlComRls`) | adicionado |
| Dois testes que passavam por acidente | **corrigidos** e verificados por fuzzing |
| Query executada contra Postgres real | **pendente** |

**O defeito.** `buscarPorTokenHash` é a única query do sistema que roda com
`app.tenant_id` desligado — o tenant ainda é desconhecido. A política de
`sessoes` permite essa leitura (`tenant_atual() IS NULL`), mas `usuarios` tem
política estrita. Com o contexto desligado, `tenant_id = tenant_atual()` avalia
para `NULL`, nenhuma linha de `usuarios` fica visível, e o `JOIN` eliminava a
própria sessão procurada. Sintoma: login responde 200, cada request seguinte
falha com "Sessão inválida ou expirada".

**Por que nada pegou.** O `pg-mem` não implementa Row-Level Security, e o caminho
em memória — o único exercitado por HTTP — não tem política alguma. 281 testes
passavam sobre um login que não funcionaria contra Postgres real.

**O segundo defeito, encontrado no caminho.** `SessaoInterna` carregava `papel`,
e `resolverContexto` o ignorava e relia de `usuarios`. O campo era redundante e
perigoso: rebaixar um usuário não rebaixaria a sessão já aberta.

**A prova de que a correção funciona.** `SqlComRls` emula as políticas reais do
migration. Reintroduzir o `JOIN` derruba **dois** testes; sem ele, 11 passam. A
verificação de `usuarios` vem antes da de `sessoes` porque, se um lado do JOIN é
invisível, o resultado inteiro é vazio.

**Dois testes que passavam por acidente, corrigidos.** O de regressão lia
`queries.at(-1)` antes de chamar a query — validava o `INSERT`. E o `SqlFalso`
devolvia `papel_usuario`, coluna que a query real não seleciona mais.

**Lição de processo registrada.** `tsc` pegou o que `vitest` não: corrigi a
interface `RepositorioSessoes.criar` mas não a assinatura da classe, porque a
substituição de texto não casou e silenciosamente não fez nada. Os dois gates
são necessários; nenhum substitui o outro.

### 9.17 Relatório de fim de etapa — 2.11 (modelo obrigatório)

**Arquivos alterados.** `src/fiscal/servidor/{portas-servidor,repositorios-memoria,repositorios-postgres,sessao}.ts`
e `src/fiscal/servidor/repositorios-postgres.test.ts`.

**O que foi corrigido.** O `JOIN usuarios` na consulta por token, que tornaria o
login inoperante sob RLS; e o `papel` guardado na sessão, que mantinha
autorização velha.

**O que foi adicionado.** `SqlComRls`, executor que implementa a política de RLS
do migration, e dois testes de regressão.

**Testes executados e resultado.** `tsc` 0 erros; `eslint` 0 erros e 6 warnings
pré-existentes; `vitest` **281 passando, 13 pulados**; `vite build` exit 0 com
bundle limpo; fumaça HTTP do fluxo autenticado **7/7**; fuzzing da regressão
confirmado nos dois sentidos.

**Regras fiscais e fontes.** Nenhuma.

**Integrações reais x simuladas.** Nenhuma integração fiscal.

**Homologações pendentes.** Executar a query corrigida contra Postgres real — a
prova é de fuzzing contra um executor que emula a RLS, não contra o Postgres.

**Limitações conhecidas.** O `SqlComRls` emula as políticas que eu entendi do
migration. Se a minha leitura da política estiver errada, o fake está errado
junto. Só a execução real resolve.

**Próximas prioridades.** Rodar `validacao-postgres.test.ts` contra a instância
do Lovable Cloud. Agora ela tem mais valor: cobre também a C5, que é o caminho
da sessão.

### 9.18 Etapa 2.16 — classificador fiscal com tabelas oficiais (2026-10-16)

Continuação da frente de regras. Substitui **heurística inventada por tabela
oficial** na classificação de operação.

| Item | Situação |
|---|---|
| `src/fiscal/classificacao.ts` + 33 testes | criado |
| Regras no registro | 3 → **5** (CFOP e CST com fonte) |
| Capacidade nova na cobertura | "Classificação fiscal (CFOP, CST, CSOSN)" |
| Classificador escolhe tributação sozinho | **não**, e não deve |

**A regra que governa o classificador:** quando a tabela não cobre o caso,
devolve pendência — não inventa código. `crt: "1"` devolve "CSOSN não
determinado"; sem `tributacao`, devolve "Tributação não informada" em vez de
assumir `00`; CFOP fora da tabela devolve "CFOP não determinável". E
`completa === false` sempre que há pendência.

**Por que não escolhe a tributação.** A escolha entre as 15 situações da Tabela
B depende de legislação estadual, de benefício fiscal e de cadastro do
contribuinte. Nada disso é normativa em tabela nacional — e nenhum foi
inventado. Um classificador que "resolve" isso estaria fabricando decisão
fiscal, que é exatamente o que o projeto se propõs a não fazer.

### 9.19 Relatório de fim de etapa — 2.16 (modelo obrigatório)

**Arquivos alterados.** Novos: `src/fiscal/classificacao.ts`,
`src/fiscal/classificacao.test.ts`. Alterados: `src/fiscal/regras-oficiais.ts`,
`src/fiscal/regras-oficiais.test.ts`, `src/knowledge/cobertura.ts`,
`src/knowledge/cobertura.test.ts`.

**O que foi implementado.** Tabelas oficiais de CFOP, CST e CSOSN no domínio, e
um classificador que as consulta e declara pendência quando não cobre.

**O que não foi implementado, e por quê.** Escolha automática de tributação.
Não é normativa; seria fabricação.

**Testes executados e resultado.** `tsc` 0 erros; `eslint` 0 erros e 6 warnings;
`vitest` **368 passando, 13 pulados**, 26 arquivos (era 334/25); `vite build`
exit 0; trava na cobertura verificada.

**Regras fiscais e fontes.** 2 novas (Convênio SINIEF s/nº de 15/12/1970 —
CFOP e CST). Total 5, todas `validada_tecnicamente`.

**Integrações reais x simuladas.** Nenhuma mudança.

**Homologações pendentes.** Conferir os atos originais; validar contra Postgres
real; regenerar `bun.lock`.

**Limitações conhecidas.** `CFOP_CONHECIDOS` cobre 24 códigos, não a tabela
completa. CST de PIS, COFINS, IPI e da reforma não mapeados. Nenhum documento
autorizado em nenhum ambiente.

**Próximas prioridades.** Mais tabelas oficiais (PIS/COFINS, IPI, códigos de
rejeição); aplicar migrações e rodar C1–C9.

### 9.20 Etapa 2.15 — primeiras regras fiscais com fonte (2026-10-15)

Resposta a "o sistema não parece ser um emissor de documentos reais". O
diagnóstico estava certo. Esta etapa ataca a raiz — a que o usuário priorizou:
sem regra validada, XML bem-formado é ficção bem-formada.

**Bug real encontrado:** `src/simulation/documento-saida.ts` tinha cópia própria
de `dvModulo11` com `Number(base[i])`. Com CNPJ alfanumérico (IN RFB
2.229/2024, vigente desde 2026), `Number("A")` é `NaN` e a chave inteira ficava
com DV `NaN` — inválida, sem erro visível.

| Item | Situação |
|---|---|
| `src/fiscal/chave-acesso.ts` (domínio, 22 testes) | criado |
| `src/fiscal/regras-oficiais.ts` (3 regras com fonte, 13 testes) | criado |
| Verificação independente | contra exemplo publicado no MOC 7.00, DV 5 |
| Regras `aprovada_para_uso` | **zero** — conferência no PDF original não feita |
| Cópia com bug no simulador | removida; delega ao domínio |
| Isolamento do simulador | preservado — zero import de servidor/autenticação |

**Por que nenhuma regra está aprovada.** O portal `nfe.fazenda.gov.br` bloqueia
requisição automatizada (loop de redirect 302 sem cookie de sessão) e o PDF do
MOC 7.00 não pôde ser aberto. As regras foram confirmadas por múltiplas fontes
independentes que citam o MOC — não pelo texto original.
`docs/atualizacao-normativa.md` exige a conferência original antes de promover.

**Um erro meu, registrado.** O primeiro rascunho do teste afirmava DV `6` —
valor inventado. A implementação estava certa e o teste errado; a âncora
oficial pegou. Um teste que não tem valor esperado vindo de fonte externa só
mede o código contra si mesmo.

### 9.21 Relatório de fim de etapa — 2.15 (modelo obrigatório)

**Arquivos alterados.** Novos: `src/fiscal/chave-acesso.ts`,
`src/fiscal/chave-acesso.test.ts`, `src/fiscal/regras-oficiais.ts`,
`src/fiscal/regras-oficiais.test.ts`. Alterados:
`src/simulation/documento-saida.ts`, `src/simulation/documento-saida.test.ts`,
`src/knowledge/cobertura.ts`, `src/knowledge/cobertura.test.ts`.

**O que foi implementado.** Implementação oficial da chave de acesso e do DV no
domínio, com 3 regras registradas tendo fonte normativa e caso de teste
falseável, mais executor que roda os casos contra o código real.

**O que foi corrigido.** Bug de `NaN` na chave com CNPJ alfanumérico, e a cópia
duplicada no simulador.

**Testes executados e resultado.** `tsc` 0 erros; `eslint` 0 erros e 6 warnings;
`vitest` **334 passando, 13 pulados**, 25 arquivos (era 298/23); `vite build`
exit 0; isolamento do simulador verificado; trava nova na cobertura.

**Regras fiscais e fontes.** 3 regras com fonte (MOC 7.00 e IN RFB 2.229/2024),
todas `validada_tecnicamente`, nenhuma liberada para cálculo real.

**Integrações reais x simuladas.** Nenhuma mudança. Gateways seguem `Mock`.

**Homologações pendentes.** Conferir o MOC 7.00 no PDF original para promover as
regras; validar contra Postgres real; regenerar `bun.lock`.

**Limitações conhecidas.** As 3 regras cobrem só a chave de acesso. Não cobrem
tributo, CFOP, CST, alíquota, rejeição, XSD, assinatura ou transmissão. Nenhum
documento autorizado em nenhum ambiente.

**Próximas prioridades.** Buscar mais documentação oficial (CFOP no CONFAZ,
tributos, códigos de rejeição) e ampliar o registro; aplicar migrações e rodar
a validação C1–C9.

### 9.22 Etapa 2.14 — deliverables documentais (2026-10-15)

Cinco documentos pedidos. **Três não existiam; dois existiam e estavam
desatualizados.**

| Documento | Situação anterior | Ação |
|---|---|---|
| Manual do desenvolvedor | inexistente | criado (220 linhas) |
| Procedimento de atualização normativa | inexistente | criado (182 linhas) |
| Relatório final de limitações | inexistente | criado (149 linhas) |
| Mapa de integrações | existia, de 23/09, **zero menções a tenant** | revisado (107 → 142 linhas) |
| Arquitetura | existia, atualizado na Etapa 2.5 | **mantido** — já descreve multi-tenant e Postgres |

**A descoberta que mudou o escopo:** `docs/` já tinha `architecture.md`,
`integration-map.md`, `modelo-dados.md`, `fiscal-assumptions.md` e
`test-scenarios.md`. Dois dos cinco pedidos já existiam. Criar novos arquivos
teria gerado duas versões da mesma verdade. `integration-map.md` foi revisado
porque descrevia um **back-end Python separado que foi abandonado** — a divisão
atual é front-end / servidor TanStack / provedor, e a revisão anterior não
sabia que multi-tenant existia.

### 9.23 Relatório de fim de etapa — 2.14 (modelo obrigatório)

**Arquivos alterados.** Novos: `docs/manual-desenvolvedor.md`,
`docs/atualizacao-normativa.md`, `docs/relatorio-limitacoes.md`. Alterado:
`docs/integration-map.md`.

**O que foi implementado.** Três documentos novos e a revisão de um quarto,
todos escritos contra o código real — nenhuma afirmação que o repositório não
sustente.

**O que não foi implementado, e por quê.** Nenhum documento de arquitetura
novo: `architecture.md` já estava atualizado desde a Etapa 2.5.

**Testes executados e resultado.** Documentação não altera comportamento;
gate inalterado e reverificado: `tsc` 0 erros; `eslint` 0 erros e 6 warnings;
`vitest` **298 passando, 13 pulados**, 23 arquivos; `vite build` exit 0.

**Regras fiscais e fontes.** Nenhuma nova. O relatório de limitações registra
que **nenhuma documentação fiscal oficial foi consultada** — é a primeira coisa
que precisa mudar antes de qualquer afirmação de conformidade.

**Integrações reais x simuladas.** Nenhuma mudança. Os gateways seguem `Mock`.

**Homologações pendentes.** As mesmas, e o relatório de limitações agora as
lista em ordem de valor por esforço.

**Limitações conhecidas.** O procedimento de atualização normativa **nunca foi
executado** — nenhuma regra foi promovida de `candidata` a `validada`. Está
escito no próprio documento.

**Próximas prioridades.** Validação contra Postgres real; regenerar
`bun.lock`.

### 9.24 Etapa 2.13 — extração do cromo de emissão (2026-10-15)

**A medição derrubou a estimativa de trabalho.** A estimativa era "~400 linhas
de cromo compartilhado" nas seis telas de emissão. A medição real: o núcleo
comum às seis é de **56 linhas normalizadas**, quase toda tag de fechamento de
JSX. Os ~400 linhas mediam a soma da duplicação aos pares (76–125 linhas
idênticas por par), não o que é extraível.

O cromo de verdade — `PageHeader`, `Documented`, `ResultadoAlert`,
`ExportarDocumento`, `useEmissao`, `brl`, primitivos de `ui/` — **já estava
extraído em componentes**.

| Item | Situação |
|---|---|
| Núcleo comum real medido | 56 linhas normalizadas |
| Estimativa anterior | ~400 linhas (errada — media duplicação aos pares) |
| Bloco semântico realmente idêntico nas 6 | 1 (o spinner/ícone de envio) |
| Extraído | `IconeTransmissao` + 6 testes |
| Saldo | 21 inserções, 37 remoções |
| Fusão das 6 rotas em 1 | **não feita, não repropor** |

**O que continua fora, de propósito:** `variant`, `className`, `onClick`, o texto
do botão e o wrapper `<Documented>`. Cada família tem o seu `docId` (`m2.*` a
`m7.*`) e o seu texto; fundir apagaria documentação específica de módulo.

### 9.25 Relatório de fim de etapa — 2.13 (modelo obrigatório)

**Arquivos alterados.** Novo: `src/components/blueprint/IconeTransmissao.tsx`,
`src/components/blueprint/IconeTransmissao.test.tsx`. Alterados: as seis rotas de
emissão e `vitest.config.ts` (que passou a aceitar `*.test.tsx`).

**O que foi implementado.** Um componente, testado, para o único bloco
genuinamente comum às seis telas.

**O que não foi implementado, e por quê.** A fusão das seis rotas. A medição
mostrou que o ganho seria marginal e o custo seria a perda de `docId` e de texto
específicos por família.

**Testes executados e resultado.** `tsc` 0 erros; `eslint` 0 erros e 6 warnings
pré-existentes; `vitest` **298 passando, 13 pulados**, 23 arquivos (era 292/22);
`vite build` exit 0; seis rotas em 200; `lucide-send size-4` no HTML servido das
seis; rótulos e `docId` por família verificados.

**Regras fiscais e fontes.** Nenhuma.

**Integrações reais x simuladas.** Nenhuma mudança.

**Homologações pendentes.** As mesmas de antes.

**Limitações conhecidas.** Verificação no dev server. `bun.lock` continua
dessincronizado.

**Próximas prioridades.** Deliverables documentais faltantes.

### 9.26 Etapa 2.12 — cabeçalhos de segurança (2026-10-15)

Motivado pela verificação do que está publicado em
`fiscal-friend-43.lovable.app`: HSTS, `x-content-type-options` e
`referrer-policy` presentes; `Content-Security-Policy` e `X-Frame-Options`
**ausentes**.

| Item | Situação |
|---|---|
| Módulo puro com a política (`src/lib/headers-seguranca.ts`) | implementado + 11 testes |
| Middleware aplicando em toda resposta (`src/start.ts`) | implementado |
| Headers verificados em servidor real | sim, no dev server |
| Headers verificados no preview de produção | **não** — preset Cloudflare, preview exige wrangler |
| XSS mitigado por nonce/hash | **não** — `'unsafe-inline'` em `script-src` |

**Por que no middleware.** O `_headers` gerado pelo Nitro é sobrescrito a cada
build, e o app pode mudar de host. Os headers passam a seguir o código.

**O que a política não faz, dito explicitamente.** `script-src` precisa de
`'unsafe-inline'` porque o TanStack Start injeta dois scripts inline no HTML
servido (bootstrap de hydration e restauração de scroll). Sem ele o app não
hidrata; com ele, um XSS já existente continua executando. A política reduz
superfície de ataque — injeção de script de terceiro, iframe alheio, plugins,
mudança de `<base>`, exfiltração por `fetch` — mas **não substitui** sanitização
de entrada.

**Um middleware que não fazia nada, sem erro.** A primeira versão testava
`resultado instanceof Response`. Em `requestMiddleware`, `next()` devolve o
**contexto** do request (`{request, pathname, handlerType, context, response}`),
não a `Response`. O teste era sempre falso: nenhum header era aplicado e nenhum
erro surgia. Os 11 testes de unidade passavam verdes sobre um middleware inerte
— só a verificação contra servidor real pegou.

### 9.27 Relatório de fim de etapa — 2.12 (modelo obrigatório)

**Arquivos alterados.** Novos: `src/lib/headers-seguranca.ts`,
`src/lib/headers-seguranca.test.ts`. Alterado: `src/start.ts`.

**O que foi implementado.** Política CSP e três cabeçalhos em módulo puro e
testado, aplicados por middleware a toda resposta.

**O que foi corrigido.** Um middleware inerte, por hipótese errada sobre o que
`next()` devolve.

**Testes executados e resultado.** `tsc` 0 erros; `eslint` 0 erros e 6 warnings
pré-existentes; `vitest` **292 passando, 13 pulados**; `vite build` exit 0;
headers confirmados em `/` e `/documentos`; fumaça HTTP **8/8** com "CSP
presente na resposta de login"; 7 rotas em 200; middleware compilado no servidor
e ausente do bundle do cliente.

**Regras fiscais e fontes.** Nenhuma.

**Integrações reais x simuladas.** Nenhuma mudança.

**Homologações pendentes.** Confirmar os headers no ambiente publicado do
Lovable após o próximo deploy.

**Limitações conhecidas.** Verificação feita no dev server; o preview de
produção não pôde rodar (preset Cloudflare module, preview via wrangler, sem
rede). `'unsafe-inline'` em `script-src` mantém a política aquém do que seria
possível com nonce.

**Próximas prioridades.** Rodar a validação contra Postgres real, que continua
sendo o elo não provado mais importante.

### 9.28 Relatório de fim de etapa — 2.7 (modelo obrigatório)

**Arquivos alterados.** Novos: `src/fiscal/servidor/{conexao-postgres,ambiente}.ts`
e seus dois arquivos de teste. Modificados: `src/fiscal/servidor/sessao.functions.ts`,
`src/fiscal/servidor/{portas-servidor,sessao,repositorios-memoria,repositorios-postgres}.ts`,
`src/fiscal/servidor/{sessao,repositorios-postgres}.test.ts`,
`src/fiscal/schema.test.ts`, `db/migrations/001_fundacao.sql`, `eslint.config.js`,
`.env.example`, `package.json`, `README.md`, `CHANGELOG.md` e
`docs/{banco-de-dados,seguranca-multiempresa,auditoria-tecnica}.md`.

**Implementado.** `SqlExecutor` concreto com `pg` (pool por processo,
`emTransacao` com `BEGIN`/`COMMIT`/`ROLLBACK` e liberação da conexão inclusive em
erro); leitura de configuração e decisão de persistência como função pura;
repositórios Postgres ligados à conexão real; restrição de lint impedindo
`conexao-postgres` de ser importado por rota, componente ou hook; variáveis
`SUPABASE_DB_URL`/`DATABASE_URL`/`DATABASE_SSL`/`FISCAL_PERSISTENCIA` documentadas
em `.env.example`.

**Corrigido.** (1) A política de RLS de `sessoes` era `tenant_id = tenant_atual()`
pura e faria o login devolver zero linhas em produção sem erro algum — política
dividida em leitura e escrita, e toda escrita passou a receber `tenantId`
explícito. (2) `SET LOCAL app.tenant_id = $1` não existe no Postgres; a forma
correta é `set_config('app.tenant_id', $1, true)`.

**Testes.** 195 → **217** (+22: 9 do executor com pool falso, 10 da decisão de
persistência, 3 de escrita entre tenants, mais a verificação estática da política
de RLS de `sessoes`, já que pg-mem não implementa RLS).

**Regras fiscais e fontes.** Nenhuma. Nenhuma fonte oficial consultada.

**Integrações reais x simuladas.** Nenhuma integração fiscal. A integração com o
banco é **código real, execução não verificada**: o executor foi testado com pool
falso. Nenhuma consulta rodou contra um Postgres.

**Homologações pendentes.** Aplicar a migração na instância do Lovable Cloud e
exercitar login/logout de verdade; confirmar que a política de RLS de `sessoes`
se comporta como o teste estático afirma; confirmar que o pooler do Supabase
preserva `set_config` em modo transação.

**Limitações conhecidas.** Sem conexão validada; sem rota de documento exigindo
contexto; sem MFA nem limite por IP; `bun.lock` dessincronizado (`pg-mem`, `pg`,
`@types/pg` ausentes) — o sandbox não tem `bun`; 3 vulnerabilidades pré-existentes
em `tinypool` (via `vitest`) permanecem porque corrigi-las exigiria
`npm audit fix --force`, que quebra o `vitest`.

**Próximas prioridades.** Colocar as rotas de documento atrás de
`exigirContexto()` e ligar o motor monetário às entidades persistidas — o banco
existe, mas o produto ainda não o usa.

