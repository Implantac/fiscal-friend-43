/**
 * TESTES DO PARSER XML — correção (âncoras sticky) e comportamento sob
 * entrada hostil.
 *
 * A mudança para regex sticky (`y`) existiu por um motivo de segurança: a
 * versão anterior fatiava o restante do documento a cada comentário, nome de
 * tag e atributo — O(n²). Com a API aberta aceitando 5 MB de XML, um corpo
 * de `<!--x-->` repetido centenas de milhares de vezes levava o worker a
 * copiar terabytes de string. Estes testes travam a semântica (que não pode
 * ter mudado) e o tempo de parse (que deve ser linear).
 */
import { describe, expect, it } from "vitest";
import { ErroXml, atributo, descendente, filho, parseXml, textoDe } from "./parser";

describe("semântica do parser", () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!-- comentário fora da raiz -->
<nfeProc versao="4.00">
  <infNFe Id="NFe35240112345678000195550010000000011000000010">
    <ide><cUF>35</cUF><natOp>VENDA</natOp></ide>
    <det nItem="1"><prod><xProd>Produto A</xProd><vProd>10,00</vProd></prod></det>
  </infNFe>
</nfeProc>`;

  it("raiz, atributos, descendentes e texto", () => {
    const doc = parseXml(xml);
    expect(doc.raiz.nome).toBe("nfeProc");
    expect(atributo(doc.raiz, "versao")).toBe("4.00");

    const inf = filho(doc.raiz, "infNFe");
    expect(inf).not.toBeNull();
    expect(atributo(inf!, "Id")).toContain("NFe3524");

    const cUF = descendente(inf!, "cUF");
    expect(textoDe(cUF!, "x")).toBeNull(); // texto direto, não filho
    expect(cUF?.texto).toBe("35");
    expect(descendente(doc.raiz, "xProd")?.texto).toBe("Produto A");
  });

  it("número da linha da tag de abertura (o achado aponta a linha certa)", () => {
    const doc = parseXml(xml);
    // Linha 1 = declaração, 2 = comentário, 3 = <nfeProc>, 4 = <infNFe>.
    expect(doc.raiz.linha).toBe(3);
    expect(filho(doc.raiz, "infNFe")?.linha).toBe(4);
    expect(doc.totalLinhas).toBe(8);
  });

  it("prefixo de namespace é ignorado no nome local", () => {
    const doc = parseXml('<nfe:NFe xmlns:nfe="urn:ind"><nfe:infNFe/></nfe:NFe>');
    expect(doc.raiz.nome).toBe("NFe");
    expect(filho(doc.raiz, "infNFe")).not.toBeNull();
  });

  it("entidades nomeadas e CDATA", () => {
    const doc = parseXml("<a><b>A &amp; B</b><c><![CDATA[<literal>]]></c></a>");
    expect(filho(doc.raiz, "b")?.texto).toBe("A & B");
    expect(filho(doc.raiz, "c")?.texto).toBe("<literal>");
  });

  it("DOCTYPE é recusado por segurança (expansão de entidade)", () => {
    expect(() => parseXml('<!DOCTYPE nfe [<!ENTITY x "boom">]><nfe>&x;</nfe>')).toThrow(ErroXml);
    try {
      parseXml("<!DOCTYPE nfe []><nfe/>");
      expect.unreachable();
    } catch (e) {
      expect((e as Error).message).toContain("DOCTYPE");
    }
  });

  it("tag não fechada e lixo após a raiz viram ErroXml com linha", () => {
    expect(() => parseXml("<a><b></a>")).toThrow(ErroXml);
    expect(() => parseXml("<a></a><b></b>")).toThrow("após o elemento raiz");
    try {
      parseXml("<a>\n<b>\n</b>");
      expect.unreachable();
    } catch (e) {
      // Aponta a linha da tag de abertura do elemento que ficou sem fechamento.
      expect((e as ErroXml).linha).toBe(1);
      expect((e as Error).message).toContain("não foi fechado");
    }
  });
});

describe("entrada hostil (regressão O(n²) → linear)", () => {
  it("5 MB de comentários parseia em segundos", () => {
    // ~470 mil comentários. Na versão com slice por comentário, cada passo
    // copiava o restante do documento (média de ~2,5 MB × 470 mil ≈ TB de
    // cópia): o parse não terminava em tempo algum.
    const comentario = "<!--xxxx-->";
    const alvoBytes = 5_000_000;
    const n = Math.floor(alvoBytes / comentario.length);
    const xml = `<r>${comentario.repeat(n)}</r>`;

    const inicio = Date.now();
    const doc = parseXml(xml);
    const duracao = Date.now() - inicio;

    expect(doc.raiz.nome).toBe("r");
    // Linear de verdade: centenas de ms. O teto é generoso para CI lenta —
    // o ponto é que o teste TERMINA, o que a versão antiga não fazia.
    expect(duracao).toBeLessThan(5_000);
  });

  it("40 mil tags irmãs com atributos parseiam em tempo linear", () => {
    const bloco = '<a k="v"/>';
    const xml = `<r>${bloco.repeat(40_000)}</r>`;
    const inicio = Date.now();
    const doc = parseXml(xml);
    const duracao = Date.now() - inicio;
    expect(doc.raiz.filhos).toHaveLength(40_000);
    expect(duracao).toBeLessThan(5_000);
  });

  it("comentários intercalados com espaços no conteúdo", () => {
    const doc = parseXml("<r> <a/> <!--um--> <b/> <!--dois--> </r>");
    expect(doc.raiz.filhos.map((f) => f.nome)).toEqual(["a", "b"]);
  });
});
