/**
 * CG-NFCE65-OFICIAL Etapa C — canonicalização XML C14N 1.0 inclusiva.
 * Recorte suficiente para o XML NFC-e gerado pelo motor oficial.
 */

export type NoXmlC14n = {
  nome: string;
  atributos: Array<{ nome: string; valor: string }>;
  filhos: Array<NoXmlC14n | string>;
};

function decodificar(valor: string): string {
  return valor
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function escaparTexto(valor: string): string {
  return valor.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r/g, "&#xD;");
}

function escaparAtributo(valor: string): string {
  return valor
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/"/g, "&quot;")
    .replace(/\t/g, "&#x9;")
    .replace(/\n/g, "&#xA;")
    .replace(/\r/g, "&#xD;");
}

export function parseXmlC14n(xml: string): NoXmlC14n {
  const fonte = xml.replace(/^\uFEFF/, "").replace(/^<\?xml[^?]*\?>/, "").trim();
  let i = 0;

  function pularEspaco() {
    while (i < fonte.length && /\s/.test(fonte[i]!)) i += 1;
  }

  function lerNome(): string {
    const inicio = i;
    while (i < fonte.length && /[A-Za-z0-9_:.\\-]/.test(fonte[i]!)) i += 1;
    if (inicio === i) throw new Error("XML inválido: nome esperado.");
    return fonte.slice(inicio, i);
  }

  function lerElemento(): NoXmlC14n {
    if (fonte[i] !== "<") throw new Error("XML inválido: elemento esperado.");
    i += 1;
    const nome = lerNome();
    const atributos: Array<{ nome: string; valor: string }> = [];
    while (i < fonte.length) {
      pularEspaco();
      if (fonte[i] === "/" && fonte[i + 1] === ">") {
        i += 2;
        return { nome, atributos, filhos: [] };
      }
      if (fonte[i] === ">") {
        i += 1;
        break;
      }
      const attrNome = lerNome();
      pularEspaco();
      if (fonte[i] !== "=") throw new Error("XML inválido: atributo sem valor.");
      i += 1;
      pularEspaco();
      const aspas = fonte[i];
      if (aspas !== "\"" && aspas !== "'") throw new Error("XML inválido: aspas do atributo.");
      i += 1;
      const inicio = i;
      while (i < fonte.length && fonte[i] !== aspas) i += 1;
      atributos.push({ nome: attrNome, valor: decodificar(fonte.slice(inicio, i)) });
      i += 1;
    }
    const filhos: Array<NoXmlC14n | string> = [];
    while (i < fonte.length) {
      if (fonte.startsWith("</", i)) {
        i += 2;
        const fecha = lerNome();
        if (fecha !== nome) throw new Error(`XML inválido: fechamento ${fecha} != ${nome}.`);
        pularEspaco();
        if (fonte[i] !== ">") throw new Error("XML inválido: fechamento incompleto.");
        i += 1;
        return { nome, atributos, filhos };
      }
      if (fonte[i] === "<") {
        filhos.push(lerElemento());
      } else {
        const inicio = i;
        while (i < fonte.length && fonte[i] !== "<") i += 1;
        filhos.push(decodificar(fonte.slice(inicio, i)));
      }
    }
    throw new Error(`XML inválido: elemento ${nome} sem fechamento.`);
  }

  pularEspaco();
  return lerElemento();
}

function xmlnsDe(nomeAttr: string): string | null {
  if (nomeAttr === "xmlns") return "";
  if (nomeAttr.startsWith("xmlns:")) return nomeAttr.slice(6);
  return null;
}

function compararAtributos(a: { nome: string }, b: { nome: string }): number {
  const aXmlns = xmlnsDe(a.nome);
  const bXmlns = xmlnsDe(b.nome);
  if (aXmlns !== null || bXmlns !== null) {
    if (aXmlns === null) return 1;
    if (bXmlns === null) return -1;
    return aXmlns.localeCompare(bXmlns);
  }
  return a.nome.localeCompare(b.nome);
}

export function canonicalizarNoC14n(
  no: NoXmlC14n,
  nsHerdados: Record<string, string> = {},
): string {
  const nsAtuais = { ...nsHerdados };
  const declarados: Array<{ nome: string; valor: string }> = [];
  const comuns: Array<{ nome: string; valor: string }> = [];
  for (const attr of no.atributos) {
    const prefixo = xmlnsDe(attr.nome);
    if (prefixo !== null) {
      nsAtuais[prefixo] = attr.valor;
      if (nsHerdados[prefixo] !== attr.valor) declarados.push(attr);
    } else {
      comuns.push(attr);
    }
  }
  const atributos = [...declarados, ...comuns].sort(compararAtributos);
  let saida = `<${no.nome}`;
  for (const attr of atributos) {
    saida += ` ${attr.nome}="${escaparAtributo(attr.valor)}"`;
  }
  saida += ">";
  for (const filho of no.filhos) {
    saida += typeof filho === "string" ? escaparTexto(filho) : canonicalizarNoC14n(filho, nsAtuais);
  }
  saida += `</${no.nome}>`;
  return saida;
}

export function canonicalizarXmlC14n(xml: string): string {
  return canonicalizarNoC14n(parseXmlC14n(xml));
}

export function extrairElementoXml(xml: string, nome: string): string {
  const abre = xml.indexOf(`<${nome}`);
  if (abre < 0) throw new Error(`Elemento ${nome} ausente.`);
  const fecha = `</${nome}>`;
  const fim = xml.indexOf(fecha, abre);
  if (fim < 0) throw new Error(`Elemento ${nome} sem fechamento.`);
  return xml.slice(abre, fim + fecha.length);
}

export function localizarNo(raiz: NoXmlC14n, nome: string): NoXmlC14n | null {
  if (raiz.nome === nome) return raiz;
  for (const filho of raiz.filhos) {
    if (typeof filho === "string") continue;
    const achado = localizarNo(filho, nome);
    if (achado) return achado;
  }
  return null;
}
