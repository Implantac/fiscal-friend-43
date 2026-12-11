# API de Auditoria IBS/CBS — contrato v1.0 (serviço 1.3.1)

API para o ERP da softwarehouse enviar um XML fiscal e receber o **laudo de auditoria** já estruturado (achados, impacto em R$, correção e ticket pronto).

> **Uso:** endpoint separado para integrar uma solicitação de análise ao serviço. O resultado é um laudo de laboratório, não transmissão, autorização ou parecer fiscal. A composição da base é uma comparação interna com regras selecionadas; a regra UB16-10 foi listada como removida na NT 2026.008 v1.02 para NF-e/NFC-e, portanto o endpoint não deve prometer que identifica documentos autorizados com erro nem prever rejeição. Confirme modelo, versão, vigência e fontes antes de usar o laudo.

- Coleção pronta: [`auditoria.postman_collection.json`](./auditoria.postman_collection.json) (6 requisições, XMLs reais embutidos)
- Código do contrato: `src/auditor/api.ts` · handler: `src/auditor/api-handler.ts` · rota: `src/routes/api.v1.auditoria.ts`
- Testes: `src/auditor/api.test.ts` (12 casos)

---

## 1. Endpoint

```
POST /api/v1/auditoria
```

| Entrada | Como |
|---|---|
| **XML cru** | `Content-Type: application/xml` (ou `text/xml`), corpo = o XML |
| **JSON** | `Content-Type: application/json`, corpo `{ "xml": "…", …opções }` |

Opções (só no modo JSON):

| Campo | Tipo | Efeito |
|---|---|---|
| `laudo` | boolean | inclui `laudoTexto` no payload (texto pronto para o ticket) |
| `formatoLaudo` | `"texto" \| "pdf"` | com `"pdf"`, a resposta é o arquivo `application/pdf` (ver abaixo) |
| `marca` | string | nome da softwarehouse no cabeçalho do PDF |
| `incluirItens` | boolean | `false` omite o detalhamento item a item (payload menor) |

Limite de corpo: **5 MB**. Análise **síncrona** (uma nota típica responde em milissegundos).

## 1.1 Autenticação (obrigatória quando configurada)

A API aceita tokens por cliente. O token **nunca é guardado em texto** na configuração: a Vercel recebe apenas o SHA-256.

```
Authorization: Bearer ff43_...
```

| Cenário | Resposta |
|---|---|
| Sem cabeçalho, com `API_TOKENS` configurada | `401` + `WWW-Authenticate: Bearer` |
| Token desconhecido ou revogado | `401` |
| Token sem o escopo necessário | `403 ESCOPO_INSUFICIENTE` |
| Sem `API_TOKENS` configurada | API **aberta** (modo piloto) — `/saude` informa `"autenticacao": "aberta"` |
| `API_TOKENS` presente, mas nenhum token válido | `503 AUTENTICACAO_MAL_CONFIGURADA` — falha fechada, sem liberar acesso anônimo |

**Escopos**

| Escopo | Permite |
|---|---|
| `auditar` | auditar XML (individual e lote) |
| `laudo` | gerar o PDF do laudo (`formatoLaudo: "pdf"`) |

Gerar um token:

```bash
npx vite-node scripts/gerar-token-api.ts -- --nome suporte --escopos auditar,laudo
```

O script imprime o token uma vez e a linha pronta para a variável `API_TOKENS`:

```
API_TOKENS="suporte:<sha256>:auditar,laudo;erp:<sha256>:auditar"
```

Revogar = apagar a entrada. Não há estado no servidor.

### Limite de requisições

Janela deslizante de **60 requisições por minuto por token** (ajustável em `API_RATE_LIMIT`). Excedeu → `429` com `Retry-After` e `X-RateLimit-*`.

> **Limite honesto:** em serverless cada instância tem seu próprio contador; o teto real é `limite × instâncias`. Serve para barrar laço infinito do ERP e abuso casual. Para cota global contratual, plugar Redis/Upstash no mesmo ponto do `criarLimitador`.

## 1.2 Endpoints de operação

| Endpoint | Uso |
|---|---|
| `POST /api/v1/auditoria` | audita um documento |
| `POST /api/v1/auditoria/lote` | audita até **50** documentos por chamada |
| `GET /api/v1/auditoria/saude` | estado do serviço — **sem token**, fora do rate limit |

```jsonc
// GET /api/v1/auditoria/saude
{
  "ok": true,
  "servico": "fiscal-friend-43/auditoria",
  "versaoServico": "1.3.1",
  "versaoContrato": "1.0",
  "versaoTabelas": "NT 2025.002-RTC v1.60 (04/12/2026) · IT 2025.002 v1.71 (30/10/2026)",
  "autenticacao": "obrigatoria",
  "limitePorMinuto": 60
}
```

O suporte confere `versaoTabelas` antes de mandar um laudo ao cliente: garante que o laudo cita a NT vigente.

### Lote — o caminho para reprocessar o dia inteiro

```bash
curl -X POST https://fiscal-friend-43.vercel.app/api/v1/auditoria/lote \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"documentos":[{"id":"nota-1","xml":"<nfeProc>…"},{"id":"nota-2","xml":"<CTe>…"}]}'
```

```jsonc
{
  "total": 4, "sucesso": 3, "falha": 1,
  "divergenciaTotal": { "centavos": 329, "texto": "R$ 3,29" },
  "resultados": [
    { "id": "nota-1", "status": 200, "relatorio": { … }, "erro": null },
    { "id": "quebrado", "status": 400, "relatorio": null,
      "erro": { "codigo": "XML_INVALIDO", "mensagem": "…" } }
  ],
  "emitentes": [
    {
      "cnpj": "11222333000181", "nome": "Empresa Exemplo Ltda",
      "documentos": 4, "comErro": 1, "comRisco": 3,
      "divergenciaCentavos": 292,
      "padroes": [
        { "id": "PD-BASE-ICMS", "nome": "ICMS dentro da base do IBS/CBS", "ocorrencias": 2 }
      ]
    }
  ]
}
```

Documento inválido **não derruba o lote**: volta com `status` e `erro` próprios, para o ERP reprocessar só o que falhou. `divergenciaTotal` é a soma que o gestor olha.

`emitentes` é o ranking de reincidência: agrupa por CNPJ do emitente, conta
quantos documentos têm erro/risco e **quantas vezes cada padrão de defeito
apareceu**. É o que transforma 50 laudos em uma decisão de prioridade — "o
cadastro de produto deste cliente está quebrado em 12 notas" em vez de "12
notas com problema".

### Rastreio

Toda resposta leva `X-Request-Id` e `X-Identidade` (nome do token). É o que liga o chamado do suporte ao log do servidor.

## 2. Resposta (200)

```jsonc
{
  "versaoContrato": "1.0",
  "versaoTabelas": "NT 2025.002-RTC v1.60 (04/12/2026) · IT 2025.002 v1.71 (30/10/2026)",
  "geradoEm": "2026-12-08T18:00:00.000Z",
  "documento": {
    "familia": "nfe",              // nfe | nfce | cte | nfse | desconhecido
    "modelo": "55",
    "chave": "41260911222333000181550010000000011000000010",
    "emissao": "2026-12-08T10:00:00-03:00",
    "anoEmissao": 2026,
    "ambiente": "homologacao",     // producao | homologacao
    "emitente": { "cnpj": "11222333000181", "nome": "…", "crt": "3", "uf": "PR" },
    "destinatario": { "documento": "…", "nome": "…", "uf": "SP" }
  },
  "resumo": {
    "erros": 0, "riscos": 1, "alertas": 0, "infos": 2,
    "divergenciaTributaria": { "centavos": 120, "texto": "R$ 1,20" },
    "veredito": "O laboratório encontrou 1 divergência(s) para revisão fiscal; este resultado, isoladamente, não prevê autorização ou rejeição.",
    "aprovada": false
  },
  "achados": [ /* ver §3 */ ],
  "itens":   [ /* recálculo item a item, ver §4 */ ],
  "diagnosticos": [ /* padrões de defeito conhecidos, ver §5 */ ],
  "laudoTexto": null
}
```

**Dinheiro nunca é ambíguo:** todo valor monetário é `{ "centavos": 120, "texto": "R$ 1,20" }`. Use `centavos` para somar, `texto` para exibir.

## 3. Achado (`achados[]`)

| Campo | Significado |
|---|---|
| `id` | identificador estável da regra (ex.: `BASE-UB16-10-1`, `IBS-UB35-10`) |
| `severidade` | `erro` (rejeita/invalida) · `risco` (passa, mas tributação errada) · `alerta` · `info` |
| `categoria` | `estrutura`, `cadastro`, `presenca`, `classificacao`, `calculo`, `base`, `totalizacao`, `configuracao` |
| `caminho` / `linha` | onde está no XML |
| `encontrado` / `esperado` / `diferenca` | o que o ERP gravou, o que deveria, e o impacto |
| `explicacao` / `correcao` / `suporte` | texto para técnico, para o ERP e para o atendimento |
| `regra` / `rejeicao` | regra oficial e código de rejeição, quando existe (`null` quando não há) |
| `fonte` | de onde saiu a regra (nota técnica, informe, LC) |

> **Regra de ouro do contrato:** `esperadoSefaz` (o que a SEFAZ confere) e `recalculadoLegal` (o que a lei manda) são campos distintos e nunca se misturam. Um item só é "erro de cálculo" quando `valorXml` difere de `esperadoSefaz`; só é "risco" quando `recalculadoLegal` difere da base do XML.

## 4. Item (`itens[]`)

Traz a **composição da base** (`parcelas` com sinal +/−) e, por tributo (`IBS UF`, `IBS Mun`, `CBS`):

- `valorXml`, `esperadoSefaz`, `recalculadoLegal`
- `diferencaSefaz`, `diferencaLegal`
- `aliquotaXml`, `aliquotaEfetiva` (com `viaReducao` quando há `gRed`/`pAliqEfet`)

## 5. Diagnóstico (`diagnosticos[]`)

O catálogo de **padrões de defeito** casa achados com causas conhecidas — economiza o diagnóstico do suporte:

```jsonc
{
  "id": "PD-BASE-ICMS",
  "nome": "ICMS dentro da base do IBS/CBS",
  "alcance": "todos_os_clientes",
  "responsavel": "Motor de cálculo fiscal",
  "confianca": "alta",
  "causaProvavel": "…",
  "correcao": "…",
  "evidencias": [ { "rotulo": "…", "valor": "…" } ]
}
```

## 6. Erros

| HTTP | `erro.codigo` | Quando |
|---|---|---|
| 400 | `CORPO_INVALIDO` | JSON inválido, `xml` ausente ou corpo que não é XML |
| 400 | `XML_INVALIDO` | XML malformado — inclui `erro.linha` |
| 401 | `NAO_AUTORIZADO` | sem token ou token inválido (quando a autenticação está ligada) |
| 403 | `ESCOPO_INSUFICIENTE` | token sem o escopo `auditar` ou `laudo` |
| 405 | `METODO_NAO_PERMITIDO` | qualquer método que não `POST` |
| 413 | `CORPO_MUITO_GRANDE` | acima de 5 MB |
| 429 | `LIMITE_EXCEDIDO` | acima do limite por minuto — respeite `Retry-After` |

```jsonc
{ "erro": { "codigo": "XML_INVALIDO", "mensagem": "…", "linha": 12 }, "versaoContrato": "1.0" }
```

## 7. Exemplos

```bash
# XML cru
curl -X POST http://localhost:8080/api/v1/auditoria \
  -H "Content-Type: application/xml" \
  --data-binary @nota.xml

# JSON com laudo em texto
curl -X POST http://localhost:8080/api/v1/auditoria \
  -H "Content-Type: application/json" \
  -d '{"xml": "<nfeProc>…</nfeProc>", "laudo": true}'

# PDF do laudo com a marca do cliente
curl -X POST http://localhost:8080/api/v1/auditoria \
  -H "Content-Type: application/json" \
  -d '{"xml": "…", "laudo": true, "formatoLaudo": "pdf", "marca": "Implantac"}' \
  -o laudo.pdf
```

## 8. Integração no ERP — padrão recomendado

1. **Suporte recebe o chamado** ("cliente reclama de imposto na nota") e exporta o XML do ERP.
2. ERP chama `POST /api/v1/auditoria` e exibe `resumo.veredito` + `achados[]` na tela de atendimento.
3. Se `diagnosticos[]` não estiver vazio, o suporte já recebe a **causa provável e a correção** — sem escalar para o fiscal.
4. Para fechar o chamado, gera o **laudo PDF** (`formatoLaudo: "pdf"`) e anexa.

### Laudo em PDF: arquivo ou base64

Com `"laudo": true, "formatoLaudo": "pdf"`, a rota devolve **o arquivo binário**
(`content-type: application/pdf`, `content-disposition: attachment`) — é o que
o ERP anexa ao chamado sem conversão:

```bash
curl -X POST "$BASE/api/v1/auditoria" \
  -H "authorization: Bearer $TOKEN" -H "content-type: application/json" \
  -d '{"xml": "…", "laudo": true, "formatoLaudo": "pdf"}' \
  -o laudo.pdf
```

Quem consome em ambiente que só aceita JSON pede `?formato=json` e recebe o
mesmo PDF dentro do corpo:

```json
{
  "laudoPdf": { "formato": "pdf", "encoding": "base64", "bytes": 22460, "conteudo": "JVBERi0xLjMK…" },
  "veredito": { "titulo": "…", "aprovada": false, "erros": 6, "riscos": 2 }
}
```

O PDF exige o escopo `laudo`. O laudo em texto (`"laudo": true` sem
`formatoLaudo`) continua vindo em `laudoTexto`, dentro do JSON, e não exige
esse escopo.

> **Correção (1.3.0).** Até a 1.2.0 a rota devolvia o base64 com
> `content-type: application/pdf`: o cliente salvava um `.pdf` que era texto
> base64 e não abria. O teste antigo conferia só o cabeçalho — passou verde
> sobre um arquivo corrompido. Agora há teste que confere os bytes (`%PDF-`,
> `startxref`, `%%EOF`) e o `content-disposition`.

### Limites atuais

- **Autenticação por token** pronta (hash SHA-256, escopos, revogação por remoção). Ligar em produção = definir `API_TOKENS` na Vercel. Enquanto a variável não existir, a API responde aberta e o `/saude` avisa.
- **Rate limit por instância** (ver aviso acima). Cota global exige Redis.
- **Síncrono.** Lotes de até 50 por chamada; milhares de XMLs devem ser orquestrados pelo ERP respeitando o limite.
- **Escopo:** NF-e 55/65, CT-e 57/67 e NFS-e (DPS). Não valida XSD, não decide enquadramento (benefícios, ZFM, Simples) e não substitui a calculadora oficial da RFB — o relatório diz isso explicitamente.
