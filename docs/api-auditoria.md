# API de Auditoria IBS/CBS — contrato v1.0

API para o ERP da softwarehouse enviar um XML fiscal e receber o **laudo de auditoria** já estruturado (achados, impacto em R$, correção e ticket pronto).

> **A tese em uma frase:** o autorizador da SEFAZ confere `valor = base × alíquota` (±0,01) e não valida a composição da base. Este auditor recalcula a base pela fórmula do **art. 12 da LC 214/2025** — é assim que encontra a nota **autorizada** que paga imposto errado sem nenhuma rejeição.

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
| `formatoLaudo` | `"texto" \| "pdf"` | com `"pdf"`, a resposta vira `application/pdf` (base64) |
| `marca` | string | nome da softwarehouse no cabeçalho do PDF |
| `incluirItens` | boolean | `false` omite o detalhamento item a item (payload menor) |

Limite de corpo: **5 MB**. Análise **síncrona** (uma nota típica responde em milissegundos).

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
    "veredito": "A nota passaria no autorizador, mas há 1 risco(s) de tributação errada sem rejeição.",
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
| 405 | `METODO_NAO_PERMITIDO` | qualquer método que não `POST` |
| 413 | `CORPO_MUITO_GRANDE` | acima de 5 MB |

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

### Limites atuais (piloto)

- **Sem autenticação.** Antes de expor fora da rede, coloque token (`Authorization: Bearer`) ou mTLS no proxy. O handler já rejeita métodos indevidos e limita o corpo, mas não identifica o cliente.
- **Síncrono.** Lotes grandes (milhares de XMLs) devem ser orquestrados pelo ERP, respeitando a concorrência do servidor.
- **Escopo:** NF-e 55/65, CT-e 57/67 e NFS-e (DPS). Não valida XSD, não decide enquadramento (benefícios, ZFM, Simples) e não substitui a calculadora oficial da RFB — o relatório diz isso explicitamente.
