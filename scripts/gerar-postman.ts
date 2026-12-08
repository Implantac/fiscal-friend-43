#!/usr/bin/env node
/**
 * Gera `docs/api/auditoria.postman_collection.json` a partir das amostras
 * reais do auditor — assim a coleção nunca fica dessincronizada das amostras.
 *
 * Uso: npx vite-node scripts/gerar-postman.ts
 */

import { writeFileSync, mkdirSync } from "node:fs";
import { AMOSTRAS_TRANSPORTE } from "@/auditor/amostras-transporte";
import { AMOSTRAS } from "@/auditor/amostras";

const nfeBaseErrada = AMOSTRAS.find((a) => a.id === "base-com-icms")!.gerar();
const nfeCorreta = AMOSTRAS.find((a) => a.id === "correta")!.gerar();

const collection = {
  info: {
    name: "Fiscal Friend 43 — API de Auditoria IBS/CBS",
    description:
      "Auditor de XML fiscal (NF-e 55/65, CT-e 57/67 e NFS-e) para a equipe de suporte da softwarehouse.\n\n" +
      "O autorizador da SEFAZ confere apenas `valor = base × alíquota`. Este auditor recalcula a BASE pela " +
      "fórmula do art. 12 da LC 214/2025 e aponta a nota autorizada que paga imposto errado sem rejeição.\n\n" +
      "Contrato: versão 1.0. Dinheiro sempre como `{ centavos, texto }`.\n" +
      "Coleção gerada a partir das amostras do próprio código (scripts/gerar-postman.ts).",
    schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
  },
  variable: [
    { key: "baseUrl", value: "http://localhost:8080" },
    { key: "marca", value: "Implantac" },
    { key: "token", value: "" },
  ],
  auth: {
    type: "bearer",
    bearer: [{ key: "token", value: "{{token}}", type: "string" }],
  },
  item: [
    {
      name: "1. NF-e com ICMS dentro da base (o caso do produto)",
      request: {
        method: "POST",
        header: [{ key: "Content-Type", value: "application/xml" }],
        url: "{{baseUrl}}/api/v1/auditoria",
        body: { mode: "raw", raw: nfeBaseErrada },
        description:
          "Envia o XML cru. A resposta traz `achados` com BASE-UB16-10-1 (risco): o XML declara base " +
          "R$ 973,13 e a lei manda R$ 801,43 — a SEFAZ autoriza, o imposto sai errado.",
      },
    },
    {
      name: "2. NF-e saudável (nota de referência)",
      request: {
        method: "POST",
        header: [{ key: "Content-Type", value: "application/xml" }],
        url: "{{baseUrl}}/api/v1/auditoria",
        body: { mode: "raw", raw: nfeCorreta },
        description:
          "Base composta pela lei, sem achados de cálculo — `resumo.aprovada` deve ser true.",
      },
    },
    {
      name: "3. CT-e com ICMS na base (conhecimento de transporte)",
      request: {
        method: "POST",
        header: [{ key: "Content-Type", value: "application/xml" }],
        url: "{{baseUrl}}/api/v1/auditoria",
        body: { mode: "raw", raw: AMOSTRAS_TRANSPORTE.cteBaseErrada.xml },
        description:
          "CT-e modelo 57: base do IBS/CBS deve ser vTPrest − ICMS; o XML usou o valor cheio do serviço.",
      },
    },
    {
      name: "4. NFS-e / DPS 2027 (regra por ano)",
      request: {
        method: "POST",
        header: [{ key: "Content-Type", value: "application/json" }],
        url: "{{baseUrl}}/api/v1/auditoria",
        body: {
          mode: "raw",
          raw: JSON.stringify({ xml: AMOSTRAS_TRANSPORTE.dpsBase2027.xml, laudo: true }, null, 2),
        },
        description:
          "DPS com CST/cClassTrib em `IBSCBS/valores/trib` (NT 009). Em 2027 a base deduz apenas o ISS " +
          "(não mais PIS/COFINS) — o XML aplicou a fórmula de 2026.",
      },
    },
    {
      name: "5. Laudo em PDF (marca da softwarehouse)",
      request: {
        method: "POST",
        header: [{ key: "Content-Type", value: "application/json" }],
        url: "{{baseUrl}}/api/v1/auditoria",
        body: {
          mode: "raw",
          raw: JSON.stringify(
            { xml: nfeBaseErrada, laudo: true, formatoLaudo: "pdf", marca: "{{marca}}" },
            null,
            2,
          ),
        },
        description:
          "Resposta `application/pdf` (arquivo binário, `content-disposition: attachment`) — no Postman use " +
          '"Send and Download". Os headers `x-auditoria-veredito`, `x-auditoria-erros` e ' +
          "`x-auditoria-riscos` resumem o caso para o chamado. Para receber o PDF em base64 dentro do JSON, " +
          "acrescente `?formato=json` à URL: o arquivo vem em `laudoPdf.conteudo`.",
      },
    },
    {
      name: "5b. Laudo em PDF como JSON (base64)",
      request: {
        method: "POST",
        header: [{ key: "Content-Type", value: "application/json" }],
        url: "{{baseUrl}}/api/v1/auditoria?formato=json",
        body: {
          mode: "raw",
          raw: JSON.stringify(
            { xml: nfeBaseErrada, laudo: true, formatoLaudo: "pdf", marca: "{{marca}}" },
            null,
            2,
          ),
        },
        description:
          "Mesmo PDF, entregue dentro do JSON em `laudoPdf.conteudo` (base64). Use quando o cliente HTTP não " +
          "trabalha com resposta binária.",
      },
    },
    {
      name: "0. Saúde do serviço (sem token)",
      request: {
        method: "GET",
        header: [],
        url: "{{baseUrl}}/api/v1/auditoria/saude",
        auth: { type: "noauth" },
        description:
          "Estado do serviço: versão das tabelas (NT vigente), se a autenticação está ligada e o limite por minuto. " +
          "Fora do rate limit e sem token — é o que o monitoramento consulta.",
      },
    },
    {
      name: "6. XML malformado (tratamento de erro)",
      request: {
        method: "POST",
        header: [{ key: "Content-Type", value: "application/xml" }],
        url: "{{baseUrl}}/api/v1/auditoria",
        body: { mode: "raw", raw: "<NFe><infNFe>sem fechamento</NFe>" },
        description: "HTTP 400 com `erro.codigo = XML_INVALIDO` e a linha do problema.",
      },
    },
    {
      name: "7. Lote — reprocessar o dia inteiro",
      request: {
        method: "POST",
        header: [{ key: "Content-Type", value: "application/json" }],
        url: "{{baseUrl}}/api/v1/auditoria/lote",
        body: {
          mode: "raw",
          raw: JSON.stringify(
            {
              documentos: [
                { id: "nota-nfe", xml: nfeBaseErrada },
                { id: "nota-cte", xml: AMOSTRAS_TRANSPORTE.cteBaseErrada.xml },
                { id: "nota-invalida", xml: "<NFe><x></NFe>" },
              ],
            },
            null,
            2,
          ),
        },
        description:
          "Até 50 documentos por chamada. Um inválido não derruba o lote: volta com status e erro próprios. " +
          "`divergenciaTotal` soma o impacto para o gestor priorizar.",
      },
    },
    {
      name: "8. Token sem escopo de laudo (403)",
      request: {
        method: "POST",
        header: [{ key: "Content-Type", value: "application/json" }],
        url: "{{baseUrl}}/api/v1/auditoria",
        body: {
          mode: "raw",
          raw: JSON.stringify(
            { xml: AMOSTRAS_TRANSPORTE.cteBaseErrada.xml, laudo: true, formatoLaudo: "pdf" },
            null,
            2,
          ),
        },
        description:
          "Use um token com escopo apenas `auditar` para ver o 403 ESCOPO_INSUFICIENTE. " +
          "O PDF só é gerado com escopo `laudo`.",
      },
    },
  ],
};

mkdirSync("docs/api", { recursive: true });
writeFileSync("docs/api/auditoria.postman_collection.json", JSON.stringify(collection, null, 2));
console.log(
  "docs/api/auditoria.postman_collection.json gerado com",
  collection.item.length,
  "requisições.",
);
