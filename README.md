# Simulador Fiscal + Blueprint de Integração (ERP brasileiro)

Protótipo de interface e **blueprint técnico** para os documentos fiscais eletrônicos de um ERP
brasileiro. O sistema roda inteiramente em **Ambiente de Simulação**: nenhuma requisição é feita à
SEFAZ, à TecnoSpeed ou ao PlugNotas, e nenhum certificado, token, senha ou CNPJ real é utilizado.

## O que este projeto é

- Uma interface operacional completa dos sete módulos fiscais previstos.
- Um catálogo de metadados de engenharia acoplado à interface (Modo Desenvolvedor).
- Um registro honesto do que é **fato verificado**, do que é **ilustrativo** e do que está
  **pendente de validação**.

## Fundação de plataforma (2026-10-14)

Além do simulador, o repositório contém a camada de fundação para a plataforma
fiscal, toda testada:

- **Multi-tenant estrutural** — `tenantId` em toda entidade, isolamento aplicado
  na consulta e acesso cross-tenant negado com erro ruidoso e auditado.
- **Papéis e permissões** — administrador, fiscal, operador, suporte e auditor,
  com autorização por papel, tenant e estabelecimento.
- **Ciclo de vida do documento** — 11 estados e transições bloqueadas:
  `autorizado` exige protocolo oficial, `rejeitado` exige cStat, `transmitido`
  exige chave de idempotência, e `pendente_consulta` **não** pode virar novo
  documento (timeout não autoriza reemitir).
- **Numeração e idempotência** — reserva sequencial atômica; a mesma chave
  devolve o mesmo número, sem consumir a sequência.
- **Trilha de auditoria append-only** — registros congelados, com sanitização
  de credenciais, CPF e blocos PEM.

Detalhes: [`docs/modelo-dados.md`](docs/modelo-dados.md) ·
[`docs/seguranca-multiempresa.md`](docs/seguranca-multiempresa.md).

### Persistência e autenticação

- **Schema Postgres com Row-Level Security** (`db/migrations/001_fundacao.sql`):
  mesmo que uma query esqueça o filtro de empresa, o banco devolve zero linhas.
- **Senha e token de sessão nunca em texto** — PBKDF2 (210.000 iterações, salt
  por senha), comparação em tempo constante, bloqueio após 5 falhas.
- **Repositório real** (`src/fiscal/persistencia-postgres.ts`) com numeração
  atômica em uma única instrução e zero interpolação de SQL.
- **Conexão Postgres** (`src/fiscal/servidor/conexao-postgres.ts`) contra o
  Lovable Cloud via `SUPABASE_DB_URL`. A conexão é feita como o role `postgres`,
  **não** como `service_role`: `service_role` tem `BYPASSRLS` e anularia o
  isolamento por tenant. Com `FISCAL_PERSISTENCIA=auto` (padrão) o sistema usa
  Postgres quando há conexão; sem string de conexão em produção ele cai para
  memória **com erro explícito no log** (`avisarSeMemoriaEmProducao`) — sessões
  e documentos sumiriam a cada restart. `FISCAL_PERSISTENCIA=postgres` falha
  alto sem a string de conexão, e `memoria` explícito é recusado em produção.
- **Documentos reais** (`/documentos`): criam documento persistido com número
  reservado atomicamente, atrás de `exigirContexto()` e de verificação de papel
  no servidor. Nascem em `simulacao`, sem valor fiscal. `autorizado`,
  `transmitido`, `assinado` e `xml_validado` são **inalcançáveis** — cada um
  depende de algo que ainda não existe (XSD oficial, certificado, transmissão),
  e a tela diz qual.
- **Camada HTTP de sessão** (`src/fiscal/servidor/`): token opaco em cookie
  `HttpOnly` + `SameSite=Lax` + `Secure` em produção, apenas o hash do token
  persistido, bloqueio progressivo após 5 falhas, resposta genérica a credencial
  inválida (sem revelar se o e-mail existe) e login/logout auditados.
- **Módulos de servidor são fechados ao cliente** por regra de lint: build
  quebra se uma rota tentar importá-los. Verificado também no artefato: o bundle
  do cliente não contém a lógica de sessão.

Detalhes: [`docs/banco-de-dados.md`](docs/banco-de-dados.md) e
[`docs/seguranca-multiempresa.md`](docs/seguranca-multiempresa.md).

> **Sessão em desenvolvimento.** Sem `SUPABASE_DB_URL`/`DATABASE_URL`, a sessão
> usa repositório em memória do processo (`FISCAL_PERSISTENCIA=auto`, e `memoria`
> explícito é recusado em produção): reiniciar o servidor derruba todas as
> sessões. Defina `DEV_AUTH_EMAIL` e `DEV_AUTH_SENHA` para criar o usuário de
> desenvolvimento — não existe senha padrão no código. O tenant mostrado na tela
> de login é um UUID **derivado** de `DEV_AUTH_TENANT`; a string literal não é
> UUID e quebraria o caminho Postgres. Autenticar **não** é autorizar documento
> fiscal.

## O que este projeto não é

- Não é um emissor fiscal. Não emite, transmite, cancela nem consulta documentos reais.
- Não é fonte de alíquotas, códigos de rejeição ou leiautes oficiais.
- Não define regra fiscal: toda regra pertence ao back-end Python, versionada e datada.

## Módulos

| #   | Módulo                                              | Rota      |
| --- | --------------------------------------------------- | --------- |
| 1   | Central de suporte fiscal + prática de manifestação | `/`       |
| 2   | NF-e de Produtos — modelo 55                        | `/nfe`    |
| 3   | PDV NFC-e — modelo 65                               | `/nfce`   |
| 4   | NFS-e (fluxo PlugNotas)                             | `/nfse`   |
| 5   | CT-e de carga — modelo 57                           | `/cte`    |
| 6   | CT-e OS — modelo 67                                 | `/cte-os` |
| 7   | MDF-e — modelo 58                                   | `/mdfe`   |

## Auditor de XML (2026-12-08) — o produto de suporte

A tela `/auditor` recebe o XML do ERP (NF-e 55 / NFC-e 65) e devolve o laudo de
auditoria tributária. O diferencial está no que a SEFAZ **não** confere: a regra
UB16-10, que compararia a base do IBS/CBS com a composição do art. 12 da
LC 214/2025, está como "implementação futura" e foi removida pela NT 2026.008.
O autorizador valida apenas `valor = base × alíquota` — então uma nota com base
errada é **autorizada** e continua errada.

O auditor recalcula a base pela lei, compara com o `vBC` gravado, e aponta a
divergência em reais, com linha, regra e correção. Também confere CST de
IBS/CBS × cClassTrib (rej. 1024), alíquotas do ano, totalização e
arredondamento. Quem não tem o XML pode gerar um cenário de teste na própria
tela — inclusive com o defeito — e auditar.

Base normativa de cada verificação: [`docs/auditor-ibs-cbs.md`](docs/auditor-ibs-cbs.md).

## Modo Desenvolvedor

A alternância no cabeçalho liga, em tempo de execução, a camada de blueprint. Elementos
documentados recebem uma marca discreta; ao clicar (ou focar pelo teclado), o painel lateral
direito mostra identificação, mapeamento, tipo e obrigatoriedade, validações de interface,
responsabilidades do back-end, exemplo de payload interno, falhas previstas e rastreabilidade.

## Atalhos

- `F9` — salvar rascunho simulado
- `F10` — transmitir (simulado)
- `Tab` — navegação por teclado com foco visível

## Documentação

- [docs/architecture.md](docs/architecture.md) — estrutura do front-end e fronteiras
- [docs/integration-map.md](docs/integration-map.md) — mapa de integração TecnoSpeed / PlugNotas
- [docs/fiscal-assumptions.md](docs/fiscal-assumptions.md) — premissas, o que é fato e o que é suposição
- [docs/test-scenarios.md](docs/test-scenarios.md) — cenários de teste manual

## Estado atual (2026-12-14)

O projeto é um **simulador em Ambiente de Simulação sobre uma fundação de
plataforma real e testada** — as seções acima descrevem o que já existe:
banco com RLS, sessão, documentos persistidos, API de auditoria versionada.

O que a fundação cobre hoje:

- **Motor monetário exato** (`src/lib/money.ts`): `bigint` em centavos, sem
  `number`/`toFixed`/`Math.round`, quatro critérios de arredondamento explícitos
  e rateio por maior resto que fecha o total.
- **Modelo de pendência** (`src/domain/pendencia.ts`): nenhum número de cenário
  é exibido sem a pendência que explica por que ele não é apuração fiscal.
- **Registro de regras fiscais** (`src/fiscal/regras.ts`): fonte, vigência,
  versão, casos de teste e ciclo de vida. Continua **sem nenhuma regra
  validada** — nenhuma documentação oficial foi conferida.
- **Testes automatizados** (`npm run test`): 500+ testes — cálculo, XML,
  sessão, API do auditor, componentes. Com `DATABASE_URL`, a validação contra
  Postgres **real** (`validacao-postgres.test.ts` + `sessao.postgres.test.ts`):
  RLS, isolamento entre tenants e o ciclo completo de login.
- **CI** (`.github/workflows/ci.yml`): `npm run verify` em push/PR e um job
  com Postgres real (migrações aplicadas + validação de RLS e sessão).
- **Verificação completa** (`npm run verify`): typecheck + lint + testes.

Auditoria técnica e matriz de lacunas: [`docs/auditoria-tecnica.md`](docs/auditoria-tecnica.md).

Ainda **não** existe: emissão e transmissão reais (SEFAZ/TecnoSpeed/PlugNotas),
certificado digital, assinatura, XSD oficial versionado, cadastro de
empresa/estabelecimento em produção e o back-end Python de regras fiscais.
Nada disso é simulado como se fosse real.

## Stack

React + TypeScript + Vite, TanStack Router, Tailwind CSS, shadcn/ui, Lucide Icons.
