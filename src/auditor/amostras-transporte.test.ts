import { describe, expect, it } from "vitest";
import { AMOSTRAS_TRANSPORTE } from "./amostras-transporte";

function capturar(xml: string, regex: RegExp, nome: string): string {
  const valor = regex.exec(xml)?.[1];
  if (!valor) throw new Error(`Campo ausente na amostra CT-e: ${nome}`);
  return valor;
}

function digitoVerificador(chaveSemDv: string): string {
  let peso = 2;
  let soma = 0;
  for (let i = chaveSemDv.length - 1; i >= 0; i--) {
    soma += Number(chaveSemDv[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const digito = 11 - (soma % 11);
  return String(digito >= 10 ? 0 : digito);
}

describe("amostras CT-e: coerência da chave de acesso", () => {
  it.each([
    ["CT-e correto", AMOSTRAS_TRANSPORTE.cteCorreto.xml, "1"],
    ["CT-e com ICMS na base", AMOSTRAS_TRANSPORTE.cteBaseErrada.xml, "2"],
  ])("%s: chave, emitente e ide estão alinhados", (_nome, xml, numero) => {
    const chave = capturar(xml, /<infCte\b[^>]*\bId="CTe(\d{44})"/, "Id");
    const cnpjEmitente = capturar(xml, /<emit>[\s\S]*?<CNPJ>(\d{14})<\/CNPJ>/, "CNPJ do emitente");
    const modelo = capturar(xml, /<mod>(\d+)<\/mod>/, "modelo");
    const serie = capturar(xml, /<serie>(\d+)<\/serie>/, "série").padStart(3, "0");
    const nCT = capturar(xml, /<nCT>(\d+)<\/nCT>/, "número do CT-e").padStart(9, "0");
    const [, ano, mes] = /<dhEmi>(\d{4})-(\d{2})-/.exec(xml) ?? [];
    if (!ano || !mes) throw new Error("Data de emissão ausente na amostra CT-e");
    const anoMes = `${ano.slice(-2)}${mes}`;

    expect(chave).toHaveLength(44);
    expect(chave.slice(0, 2)).toBe("35");
    expect(chave.slice(2, 6)).toBe(anoMes);
    expect(chave.slice(6, 20)).toBe(cnpjEmitente);
    expect(chave.slice(20, 22)).toBe(modelo);
    expect(chave.slice(22, 25)).toBe(serie);
    expect(chave.slice(25, 34)).toBe(nCT);
    expect(chave[43]).toBe(digitoVerificador(chave.slice(0, 43)));
    expect(nCT).toBe(String(numero).padStart(9, "0"));
  });
});
