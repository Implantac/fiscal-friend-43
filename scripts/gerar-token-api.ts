#!/usr/bin/env node
/**
 * Gera um token de API e o valor de `API_TOKENS` pronto para colar na Vercel.
 *
 *   npx vite-node scripts/gerar-token-api.ts -- --nome suporte --escopos auditar,laudo
 *
 * O token em claro aparece UMA vez no terminal. A Vercel recebe só o hash —
 * quem vazar a configuração não consegue usar a API.
 */

import { randomBytes } from "node:crypto";
import { sha256Hex } from "@/lib/api-auth";

interface Argumentos {
  nome: string;
  escopos: string;
}

function lerArgumentos(argv: string[]): Argumentos {
  const pegar = (chave: string, padrao: string) => {
    const idx = argv.indexOf(`--${chave}`);
    return idx >= 0 && argv[idx + 1] ? argv[idx + 1]! : padrao;
  };
  return { nome: pegar("nome", "suporte"), escopos: pegar("escopos", "auditar,laudo") };
}

async function principal() {
  const { nome, escopos } = lerArgumentos(process.argv.slice(2));
  const token = `ff43_${randomBytes(24).toString("base64url")}`;
  const hash = await sha256Hex(token);

  console.log("");
  console.log("Token gerado (guarde agora — não será mostrado de novo):");
  console.log("");
  console.log(`  ${token}`);
  console.log("");
  console.log("Cole isto na variável API_TOKENS da Vercel:");
  console.log("");
  console.log(`  ${nome}:${hash}:${escopos}`);
  console.log("");
  console.log("A equipe usa assim:");
  console.log("");
  console.log(`  curl -X POST https://fiscal-friend-43.vercel.app/api/v1/auditoria \\`);
  console.log(`    -H "Authorization: Bearer ${token}" \\`);
  console.log(`    -H "Content-Type: application/xml" --data-binary @nota.xml`);
  console.log("");
  console.log("Para revogar: apague a entrada correspondente em API_TOKENS.");
  console.log("");
}

await principal();
