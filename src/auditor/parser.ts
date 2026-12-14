/**
 * PARSER XML TOLERANTE PARA AUDITORIA DE XML FISCAL
 *
 * ============================================================================
 * POR QUE NÃO DOMParser
 * ============================================================================
 * DOMParser só existe no navegador; a auditoria precisa rodar em Node (testes)
 * e no servidor. Um parser próprio mínimo também permite preservar o **número
 * da linha** de cada elemento — o achado da auditoria precisa apontar "linha
 * 47, tag vBC", não apenas "campo vBC", senão a equipe de suporte não acha o
 * problema no arquivo que o cliente enviou.
 *
 * ============================================================================
 * O QUE ELE NÃO FAZ (E NÃO PRECISA FAZER)
 * ============================================================================
 * Não valida schema, não resolve entidades externas, não trata namespaces
 * além de guardar o prefixo local. XML fiscal é plano, pequeno e previsível.
 * A recusa de `<!DOCTYPE`/entidades customizadas é deliberada: impede
 * expansão de entidade (billion laughs) em arquivo enviado por terceiro.
 */

export interface ElementoXml {
  /** Nome sem prefixo de namespace (`nfe:det` → `det`). */
  nome: string;
  /** Nome completo como veio no arquivo. */
  nomeCompleto: string;
  atributos: Record<string, string>;
  filhos: ElementoXml[];
  /** Texto direto do elemento (trim). */
  texto: string;
  /** Linha (1-based) onde a tag de abertura aparece. */
  linha: number;
  pai: ElementoXml | null;
}

export interface DocumentoXml {
  raiz: ElementoXml;
  /** Número total de linhas — usado nas telas de contexto. */
  totalLinhas: number;
}

export class ErroXml extends Error {
  constructor(
    mensagem: string,
    public readonly linha: number | null = null,
  ) {
    super(mensagem);
    this.name = "ErroXml";
  }
}

const RE_DECL = /^\s*<\?xml[^>]*\?>/;
/**
 * Regex **sticky** (`y`): casam exatamente em `lastIndex`, sobre o documento
 * completo. A versão anterior fatiava o restante do texto a cada comentário,
 * nome de tag e atributo — O(n²) em XML hostil (5 MB de `<!--x-->` travava o
 * worker por minutos). Sticky mantém a semântica (âncora no ponto atual) em
 * tempo linear.
 */
const RE_COMENTARIO = /<!--[\s\S]*?-->/y;
const RE_CDATA = /<!\[CDATA\[([\s\S]*?)\]\]>/g;
const RE_NOME = /[A-Za-z_:][-A-Za-z0-9_:.]*/y;
const RE_ATRIBUTO = /([A-Za-z_:][-A-Za-z0-9_:.]*)\s*=\s*("[^"]*"|'[^']*')/y;

function semPrefixo(nome: string): string {
  const i = nome.indexOf(":");
  return i === -1 ? nome : nome.slice(i + 1);
}

class Parser {
  private pos = 0;
  private linha = 1;
  private readonly texto: string;
  private readonly total: number;

  constructor(original: string) {
    if (/<!DOCTYPE/i.test(original)) {
      throw new ErroXml(
        "XML declara DOCTYPE — recusado por segurança (risco de expansão de entidade).",
        null,
      );
    }
    // CDATA é substituído por texto escapado equivalente para que o parser
    // trate tudo uniformemente. O conteúdo não muda, só a representação.
    const semCdata = original.replace(RE_CDATA, (_, conteudo: string) =>
      String(conteudo).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"),
    );
    this.texto = semCdata;
    this.total = original.split("\n").length;
  }

  parse(): DocumentoXml {
    // Declaração XML e comentários fora da raiz não têm efeito.
    const decl = RE_DECL.exec(this.texto);
    if (decl) this.avancar(decl[0].length);

    this.pularEspacoEComentarios();
    const raiz = this.elemento(null);
    this.pularEspacoEComentarios();
    if (this.pos < this.texto.length) {
      throw new ErroXml("Conteúdo após o elemento raiz.", this.linha);
    }
    return { raiz, totalLinhas: this.total };
  }

  private avancar(n: number) {
    const fim = Math.min(this.pos + n, this.texto.length);
    for (let i = this.pos; i < fim; i++) if (this.texto[i] === "\n") this.linha++;
    this.pos = fim;
  }

  private pularEspacoEComentarios() {
    for (;;) {
      while (this.pos < this.texto.length && /\s/.test(this.texto[this.pos]!)) {
        this.avancar(1);
      }
      RE_COMENTARIO.lastIndex = this.pos;
      const m = RE_COMENTARIO.exec(this.texto);
      if (m) {
        this.avancar(m[0].length);
        continue;
      }
      return;
    }
  }

  private elemento(pai: ElementoXml | null): ElementoXml {
    const abre = this.texto.indexOf("<", this.pos);
    if (abre !== this.pos) {
      throw new ErroXml("Texto onde se esperava um elemento.", this.linha);
    }
    this.avancar(1);
    RE_NOME.lastIndex = this.pos;
    const mnome = RE_NOME.exec(this.texto);
    if (!mnome) throw new ErroXml("Nome de elemento inválido.", this.linha);
    const nomeCompleto = mnome[0];
    this.avancar(nomeCompleto.length);

    const atributos: Record<string, string> = {};
    for (;;) {
      while (this.pos < this.texto.length && /\s/.test(this.texto[this.pos]!)) this.avancar(1);
      const c = this.texto[this.pos];
      if (c === ">") {
        this.avancar(1);
        break;
      }
      if (c === "/") {
        if (this.texto[this.pos + 1] !== ">")
          throw new ErroXml("Tag de fechamento inválida.", this.linha);
        this.avancar(2);
        const vazio: ElementoXml = {
          nome: semPrefixo(nomeCompleto),
          nomeCompleto,
          atributos,
          filhos: [],
          texto: "",
          linha: this.linha,
          pai,
        };
        return vazio;
      }
      if (c === undefined) throw new ErroXml("Fim inesperado do arquivo.", this.linha);

      RE_ATRIBUTO.lastIndex = this.pos;
      const mattr = RE_ATRIBUTO.exec(this.texto);
      if (!mattr) throw new ErroXml("Atributo inválido.", this.linha);
      atributos[mattr[1]!] = descapar(mattr[2]!.slice(1, -1));
      this.avancar(mattr[0].length);
    }

    const el: ElementoXml = {
      nome: semPrefixo(nomeCompleto),
      nomeCompleto,
      atributos,
      filhos: [],
      texto: "",
      linha: this.linha,
      pai,
    };

    // Conteúdo: texto e elementos até a tag de fechamento correspondente.
    const acumulado: string[] = [];
    for (;;) {
      if (this.pos >= this.texto.length) {
        throw new ErroXml(`Elemento <${nomeCompleto}> não foi fechado.`, el.linha);
      }
      if (this.texto.startsWith("</", this.pos)) {
        const fecha = this.texto.indexOf(">", this.pos);
        if (fecha === -1) throw new ErroXml("Tag de fechamento malformada.", this.linha);
        const nomeFecha = this.texto.slice(this.pos + 2, fecha).trim();
        if (semPrefixo(nomeFecha) !== semPrefixo(nomeCompleto)) {
          throw new ErroXml(`Elemento <${nomeCompleto}> fechado por </${nomeFecha}>.`, this.linha);
        }
        this.avancar(fecha + 1 - this.pos);
        el.texto = acumulado.join("").trim();
        return el;
      }
      if (this.texto.startsWith("<!--", this.pos)) {
        this.pularEspacoEComentarios();
        continue;
      }
      if (this.texto[this.pos] === "<") {
        el.filhos.push(this.elemento(el));
        continue;
      }
      const prox = this.texto.indexOf("<", this.pos);
      const trecho = this.texto.slice(this.pos, prox === -1 ? this.texto.length : prox);
      acumulado.push(descapar(trecho));
      this.avancar(trecho.length);
    }
  }
}

function descapar(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/** Faz o parse do texto e devolve a raiz, ou lança `ErroXml` com a linha. */
export function parseXml(texto: string): DocumentoXml {
  if (!texto || !texto.trim()) throw new ErroXml("Documento vazio.", null);
  return new Parser(texto).parse();
}

/* --------------------------------------------------------------- navegação */

/** Primeiro filho com o nome (aceita nome com ou sem prefixo). */
export function filho(el: ElementoXml | null | undefined, nome: string): ElementoXml | null {
  if (!el) return null;
  const alvo = semPrefixo(nome);
  return el.filhos.find((f) => f.nome === alvo) ?? null;
}

/** Todos os filhos com o nome. */
export function filhos(el: ElementoXml | null | undefined, nome: string): ElementoXml[] {
  if (!el) return [];
  const alvo = semPrefixo(nome);
  return el.filhos.filter((f) => f.nome === alvo);
}

/** Caminho de nomes a partir da raiz ("det/imposto/IBSCBS/CST"). */
export function caminho(el: ElementoXml | null): string {
  const partes: string[] = [];
  let atual: ElementoXml | null = el;
  while (atual) {
    partes.unshift(atual.nomeCompleto);
    atual = atual.pai;
  }
  return partes.join("/");
}

/** Primeiro descendente com o nome, em profundidade (primeiro em ordem). */
export function descendente(el: ElementoXml | null | undefined, nome: string): ElementoXml | null {
  if (!el) return null;
  const alvo = semPrefixo(nome);
  for (const f of el.filhos) {
    if (f.nome === alvo) return f;
    const achado = descendente(f, alvo);
    if (achado) return achado;
  }
  return null;
}

/** Todos os descendentes com o nome, em ordem de documento. */
export function descendentes(el: ElementoXml | null | undefined, nome: string): ElementoXml[] {
  if (!el) return [];
  const alvo = semPrefixo(nome);
  const saida: ElementoXml[] = [];
  const andar = (n: ElementoXml) => {
    for (const f of n.filhos) {
      if (f.nome === alvo) saida.push(f);
      andar(f);
    }
  };
  andar(el);
  return saida;
}

/** Texto de um filho direto; `null` quando ausente ou vazio. */
export function textoDe(el: ElementoXml | null | undefined, nome: string): string | null {
  const f = filho(el, nome);
  if (!f) return null;
  const t = f.texto.trim();
  return t === "" ? null : t;
}

export function atributo(el: ElementoXml | null | undefined, nome: string): string | null {
  if (!el) return null;
  return el.atributos[nome] ?? null;
}
