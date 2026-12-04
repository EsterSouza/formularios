/**
 * O envio da cliente para a Ester levar ao Claude Cowork (pedido de 03/12/2026): um PDF com as
 * respostas, as pendências e as fotos dentro, e um zip só com os arquivos, em pastas por campo.
 *
 * Quem monta os dois é o navegador da Ester (`components/painel/BaixarEnvio.tsx`): a rota
 * `/api/formularios/<id>/pacote` só entrega a lista de arquivos com links de leitura. Assim o
 * servidor não carrega 60 fotos na memória nem devolve dezenas de MB numa resposta só (a Vercel
 * recusa resposta acima de 4,5 MB). Este arquivo roda nos dois lados e é testado no Node.
 */

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { GrupoDeArquivos, Linha, Secao } from "./leitura";

/** Nome que o Windows aceita: sem `<>:"/\|?*`, sem controle, sem ponto ou espaço no fim. */
export function nomeSeguro(nome: string, reserva = "arquivo"): string {
  const limpo = nome
    .normalize("NFC")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/:\s*/g, " - ")
    .replace(/[<>"/\\|?*]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/, "")
    .slice(0, 120)
    .trim();
  return limpo || reserva;
}

const dois = (n: number) => String(n).padStart(2, "0");

const EXTENSAO: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/heic": ".heic",
  "image/heif": ".heif",
  "image/svg+xml": ".svg",
  "application/pdf": ".pdf",
  "application/msword": ".doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
};

/**
 * Caminho de cada arquivo dentro do zip: uma pasta por campo, na ordem da tela ("01 Fotos do
 * espaço"), e o arquivo numerado com o nome que a cliente deu ("03 sala.jpg").
 */
export function caminhosNoZip(grupos: GrupoDeArquivos[]): string[][] {
  return grupos.map((g, gi) => {
    const pasta = `${dois(gi + 1)} ${nomeSeguro(g.titulo, g.chave)}`;
    return g.arquivos.map((a, ai) => {
      let nome = nomeSeguro(a.nome);
      const ext = EXTENSAO[a.tipo];
      if (ext && !/\.[a-z0-9]{2,5}$/i.test(nome)) nome += ext;
      return `${pasta}/${dois(ai + 1)} ${nome}`;
    });
  });
}

export type ItemDoPdf =
  | { grupo: string; nome: string; tipo: "imagem"; jpeg: Uint8Array }
  | { grupo: string; nome: string; tipo: "pdf"; bytes: Uint8Array }
  | { grupo: string; nome: string; tipo: "outro"; motivo: string };

export type DadosDoPdf = {
  titulo: string;
  /** Identificação e andamento: nome, e-mail, versão, envio, aceite, CPF só em máscara. */
  resumo: Linha[];
  pendencias: Array<{ texto: string; bloqueia: boolean; interno?: boolean }>;
  secoes: Secao[];
  arquivos: ItemDoPdf[];
  geradoEm: string;
};


// A4 em pontos. Visual do PDF do forms.app: pergunta em cinza, resposta em negrito, fotos com
// borda fina e legenda embaixo (pedido da Ester em 03/12/2026), mas em mosaico de 3 por linha.
const LARGURA = 595.28;
const ALTURA = 841.89;
const MARGEM = 40;
const UTIL = LARGURA - 2 * MARGEM;
const RECUO = 16;
const PRETO = rgb(0.07, 0.08, 0.12);
const CINZA = rgb(0.45, 0.47, 0.52);
const BORDA = rgb(0.84, 0.85, 0.87);
const VERMELHO = rgb(0.7, 0.13, 0.1);
const COLUNAS = 3;
const ESPACO = 12;

/** Caracteres além do Latin-1 que a fonte padrão do PDF (WinAnsi) tem. */
const WINANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";

/** Troca o que a fonte padrão não escreve (emoji, setas) para o PDF não quebrar. */
export function textoParaPdf(texto: string): string {
  let out = "";
  for (const c of texto.normalize("NFC").replace(/\t/g, " ")) {
    const cod = c.codePointAt(0)!;
    if (c === "\n" || (cod >= 0x20 && cod <= 0x7e) || (cod >= 0xa0 && cod <= 0xff) || WINANSI_EXTRA.includes(c)) out += c;
    else {
      const semAcento = c.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      out += /^[\x20-\x7e]+$/.test(semAcento) ? semAcento : "";
    }
  }
  return out;
}

function quebrar(texto: string, fonte: PDFFont, tamanho: number, largura: number): string[] {
  const linhas: string[] = [];
  for (const paragrafo of textoParaPdf(texto).split("\n")) {
    let atual = "";
    for (const palavra of paragrafo.split(/ +/)) {
      const tentativa = atual ? `${atual} ${palavra}` : palavra;
      if (fonte.widthOfTextAtSize(tentativa, tamanho) <= largura) {
        atual = tentativa;
        continue;
      }
      if (atual) linhas.push(atual);
      // Palavra maior que a linha (link, nome de arquivo): corta em pedaços.
      atual = "";
      for (const c of palavra) {
        if (fonte.widthOfTextAtSize(atual + c, tamanho) > largura && atual) {
          linhas.push(atual);
          atual = "";
        }
        atual += c;
      }
    }
    linhas.push(atual);
  }
  return linhas;
}

/** Corta o texto numa linha só, com reticências. */
function caber(texto: string, fonte: PDFFont, tamanho: number, largura: number): string {
  let t = textoParaPdf(texto).replace(/\n/g, " ");
  if (fonte.widthOfTextAtSize(t, tamanho) <= largura) return t;
  while (t && fonte.widthOfTextAtSize(`${t}…`, tamanho) > largura) t = t.slice(0, -1);
  return `${t}…`;
}

/** Monta o PDF do envio. Foto que não abre ou PDF protegido vira aviso, nunca derruba o resto. */
export async function montarPdf(dados: DadosDoPdf): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(textoParaPdf(dados.titulo));
  doc.setCreator("Formulários TreinaVISA");
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrito = await doc.embedFont(StandardFonts.HelveticaBold);

  let pagina: PDFPage = doc.addPage([LARGURA, ALTURA]);
  let y = ALTURA - MARGEM;
  const novaPagina = () => {
    pagina = doc.addPage([LARGURA, ALTURA]);
    y = ALTURA - MARGEM;
  };
  const escrever = (texto: string, o: { fonte?: PDFFont; tamanho?: number; cor?: typeof PRETO; recuo?: number; depois?: number } = {}) => {
    const fonte = o.fonte ?? normal;
    const tamanho = o.tamanho ?? 10;
    const recuo = o.recuo ?? 0;
    const altura = tamanho * 1.4;
    for (const linha of quebrar(texto, fonte, tamanho, UTIL - recuo)) {
      if (y - altura < MARGEM) novaPagina();
      y -= altura;
      pagina.drawText(linha, { x: MARGEM + recuo, y, size: tamanho, font: fonte, color: o.cor ?? PRETO });
    }
    y -= o.depois ?? 0;
  };
  /** Pergunta em cinza, resposta em negrito, como no forms.app. */
  const par = (rotulo: string, valor: string, recuo = 0, cor = PRETO) => {
    if (y < MARGEM + 40) novaPagina();
    escrever(rotulo, { tamanho: 9.5, cor: CINZA, recuo, depois: 2 });
    escrever(valor, { fonte: negrito, tamanho: 10, cor, recuo, depois: 9 });
  };
  const secao = (titulo: string) => {
    if (y < MARGEM + 90) novaPagina();
    y -= 8;
    escrever(titulo, { tamanho: 11, cor: CINZA, depois: 8 });
  };

  // Cabeçalho: data no canto, título grande.
  const data = textoParaPdf(dados.geradoEm);
  pagina.drawText(data, { x: LARGURA - MARGEM - normal.widthOfTextAtSize(data, 9), y: y - 9, size: 9, font: normal, color: PRETO });
  y -= 22;
  escrever(dados.titulo, { fonte: negrito, tamanho: 19, depois: 12 });
  for (const [rotulo, valor] of dados.resumo) par(rotulo, valor);

  if (dados.pendencias.length) {
    secao("Pendências e avisos (só para você)");
    // O texto já começa por "Falta…" ou "Aviso interno:".
    for (const p of dados.pendencias) escrever(p.texto, { fonte: negrito, recuo: RECUO, cor: p.bloqueia ? VERMELHO : PRETO, depois: 5 });
  }

  // Fotos e arquivos, por campo, no lugar da etapa Fotos (antes de Termos).
  const fotosEArquivos = async () => {
    if (!dados.arquivos.length) return;
    const largura = (UTIL - RECUO - (COLUNAS - 1) * ESPACO) / COLUNAS;
    const alturaFoto = largura * (4 / 3);
    // Título da parte não fica sozinho no pé da página: precisa caber ao menos uma linha de fotos.
    if (y < MARGEM + alturaFoto + 70) novaPagina();
    secao("Fotos e arquivos");
    const grupos: Array<{ titulo: string; itens: ItemDoPdf[] }> = [];
    for (const a of dados.arquivos) {
      const g = grupos.at(-1);
      if (g?.titulo === a.grupo) g.itens.push(a);
      else grupos.push({ titulo: a.grupo, itens: [a] });
    }
    for (const g of grupos) {
      const fotos = g.itens.filter((a): a is Extract<ItemDoPdf, { tipo: "imagem" }> => a.tipo === "imagem");
      if (y < MARGEM + 20 + (fotos.length ? alturaFoto + 22 : 30)) novaPagina();
      escrever(`${g.titulo} (${g.itens.length})`, { tamanho: 9.5, cor: CINZA, recuo: RECUO, depois: 6 });
      for (let i = 0; i < fotos.length; i += COLUNAS) {
        // A linha tem a altura da foto mais alta dela (foto deitada não deixa buraco embaixo).
        const linha = await Promise.all(
          fotos.slice(i, i + COLUNAS).map(async (f) => {
            try {
              const img = await doc.embedJpg(f.jpeg);
              const escala = Math.min(largura / img.width, alturaFoto / img.height);
              return { f, img, w: img.width * escala, h: img.height * escala };
            } catch {
              return { f, img: null, w: largura, h: alturaFoto / 2 };
            }
          })
        );
        const alturaLinha = Math.max(...linha.map((l) => l.h)) + 22;
        if (y - alturaLinha < MARGEM) novaPagina();
        for (const [c, { f, img, w, h }] of linha.entries()) {
          const x = MARGEM + RECUO + c * (largura + ESPACO);
          if (img) pagina.drawImage(img, { x, y: y - h, width: w, height: h });
          else pagina.drawText("Não abriu. Está no zip.", { x: x + 8, y: y - h / 2, size: 8.5, font: normal, color: CINZA });
          pagina.drawRectangle({ x, y: y - h, width: w, height: h, borderColor: BORDA, borderWidth: 0.7 });
          pagina.drawText(caber(`${i + c + 1}. ${f.nome}`, normal, 8, largura), { x, y: y - h - 11, size: 8, font: normal, color: CINZA });
        }
        y -= alturaLinha;
      }
      for (const a of g.itens) {
        if (a.tipo === "imagem") continue;
        const nota = a.tipo === "pdf" ? "PDF no fim deste arquivo" : a.motivo;
        escrever(`${a.nome} · ${nota}`, { fonte: negrito, recuo: RECUO, depois: 4 });
      }
      y -= 6;
    }
  };

  let fotosFeitas = false;
  for (const s of dados.secoes) {
    if (s.titulo === "Termos" && !fotosFeitas) {
      await fotosEArquivos();
      fotosFeitas = true;
    }
    secao(s.titulo);
    for (const [rotulo, valor] of s.linhas) par(rotulo, valor, RECUO);
  }
  if (!dados.secoes.length) escrever("A cliente ainda não respondeu nada.", { cor: CINZA });
  if (!fotosFeitas) await fotosEArquivos();

  // PDFs da cliente (projeto, documentos) no fim, cada um depois de uma página que diz qual é.
  for (const a of dados.arquivos) {
    if (a.tipo !== "pdf") continue;
    novaPagina();
    par(a.grupo, a.nome);
    try {
      const outro = await PDFDocument.load(a.bytes);
      const paginas = await doc.copyPages(outro, outro.getPageIndices());
      escrever(`O arquivo da cliente vem a seguir (${paginas.length} ${paginas.length === 1 ? "página" : "páginas"}).`, { cor: CINZA });
      for (const p of paginas) doc.addPage(p);
    } catch {
      escrever("Este PDF está protegido ou com defeito e não entrou aqui. Ele está no zip.", { cor: CINZA });
    }
  }

  return doc.save();
}
