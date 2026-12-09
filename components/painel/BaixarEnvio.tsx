"use client";

import { useState } from "react";
import { Aviso, dataHora } from "@/components/painel/ui";
import type { DadosDoPdf, ItemDoPdf } from "@/lib/pasta/pacote";

type Arquivo = { chave: string; titulo: string; indice: number; nome: string; tipo: string; tamanho: number; caminho: string; url: string };
type Pacote = { nome: string; arquivos: Arquivo[] };
export type FormularioParaBaixar = {
  nome: string | null;
  email: string | null;
  versao: string | null;
  situacao: string;
  cpfMascara: string | null;
  enviadoEm: string | null;
  aceiteEm: string | null;
  aceiteNome: string | null;
  secoes: Array<{ titulo: string; linhas: Array<[string, string]> }>;
  pendencias: Array<{ texto: string; bloqueia: boolean; interno?: boolean }>;
};

/** Foto que o navegador abre e reduz; HEIC e SVG ficam só no zip. */
const FOTO = /^image\/(jpeg|png|webp)$/;
/** Lado maior da foto no PDF: nítida no mosaico de 3 por linha e leve (uns 80 KB por foto). */
const LADO_MAXIMO = 1000;
const QUALIDADE = 0.72;
const AO_MESMO_TEMPO = 4;

async function baixarTodos<T>(arquivos: Arquivo[], fazer: (a: Arquivo, corpo: Blob) => Promise<T>, andou: (n: number) => void): Promise<T[]> {
  const saida: T[] = new Array(arquivos.length);
  let proximo = 0;
  let prontos = 0;
  async function trabalhar() {
    while (proximo < arquivos.length) {
      const i = proximo++;
      const r = await fetch(arquivos[i].url, { cache: "no-store" });
      if (!r.ok) throw new Error(`Não deu para baixar ${arquivos[i].nome}.`);
      saida[i] = await fazer(arquivos[i], await r.blob());
      andou(++prontos);
    }
  }
  await Promise.all(Array.from({ length: AO_MESMO_TEMPO }, trabalhar));
  return saida;
}

/** Reduz a foto para JPEG, com fundo branco (logo e assinatura em PNG transparente). */
async function reduzir(corpo: Blob): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(corpo, { imageOrientation: "from-image" });
  const escala = Math.min(1, LADO_MAXIMO / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * escala));
  canvas.height = Math.max(1, Math.round(bitmap.height * escala));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const jpeg = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", QUALIDADE));
  if (!jpeg) throw new Error("foto");
  return new Uint8Array(await jpeg.arrayBuffer());
}

function salvar(corpo: Blob, nome: string) {
  const url = URL.createObjectURL(corpo);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Botões "Baixar PDF" e "Baixar arquivos (zip)": o navegador baixa os arquivos e monta os dois.
 * Serve à pasta e às triagens (diagnóstico); `titulo` e `rotuloVersao` mudam o cabeçalho do PDF.
 */
export function BaixarEnvio({
  api,
  f,
  titulo = "Formulário da Pasta Personalizada",
  rotuloVersao = "Versão da compra",
}: {
  api: string;
  f: FormularioParaBaixar;
  titulo?: string;
  rotuloVersao?: string;
}) {
  const [andamento, setAndamento] = useState("");
  const [erro, setErro] = useState("");

  async function pacote(): Promise<Pacote> {
    const r = await fetch(`${api}/pacote`, { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || "Não deu para preparar os arquivos.");
    return d;
  }

  async function rodar(fazer: () => Promise<void>) {
    setErro("");
    try {
      await fazer();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu certo. Tente de novo.");
    } finally {
      setAndamento("");
    }
  }

  const pdf = () =>
    rodar(async () => {
      setAndamento("Preparando o PDF…");
      const p = await pacote();
      const total = p.arquivos.length;
      const itens = await baixarTodos<ItemDoPdf>(
        p.arquivos,
        async (a, corpo) => {
          const base = { grupo: a.titulo, nome: a.nome };
          if (FOTO.test(a.tipo)) {
            try {
              return { ...base, tipo: "imagem", jpeg: await reduzir(corpo) };
            } catch {
              return { ...base, tipo: "outro", motivo: "a foto não abriu; está no zip" };
            }
          }
          if (a.tipo === "application/pdf") return { ...base, tipo: "pdf", bytes: new Uint8Array(await corpo.arrayBuffer()) };
          const tipo = /heic|heif/.test(a.tipo) ? "foto do iPhone (HEIC)" : /word/.test(a.tipo) ? "arquivo do Word" : "arquivo";
          return { ...base, tipo: "outro", motivo: `${tipo}, só no zip` };
        },
        (n) => setAndamento(`Baixando os arquivos: ${n} de ${total}…`)
      );
      setAndamento("Montando o PDF…");
      const { montarPdf } = await import("@/lib/pasta/pacote");
      const dados: DadosDoPdf = {
        titulo: `${titulo}: ${f.nome || "sem nome"}`,
        geradoEm: dataHora(new Date().toISOString()),
        resumo: (
          [
            ["Cliente", f.nome || ""],
            ["E-mail", f.email || ""],
            [rotuloVersao, f.versao || ""],
            ["Situação", f.situacao],
            ["Enviado", dataHora(f.enviadoEm) || "Ainda não"],
            ["Aceite dos termos", f.aceiteEm ? `${f.aceiteNome || ""}, ${dataHora(f.aceiteEm)}` : "Ainda não"],
            ["CPF da compra", f.cpfMascara || ""],
          ] as Array<[string, string]>
        ).filter(([, v]) => v),
        pendencias: [...f.pendencias.filter((x) => x.bloqueia), ...f.pendencias.filter((x) => !x.bloqueia)],
        secoes: f.secoes,
        arquivos: itens,
      };
      const bytes = await montarPdf(dados);
      salvar(new Blob([bytes as BlobPart], { type: "application/pdf" }), `${p.nome}.pdf`);
    });

  const zip = () =>
    rodar(async () => {
      setAndamento("Preparando o zip…");
      const p = await pacote();
      if (!p.arquivos.length) throw new Error("A cliente ainda não mandou nenhum arquivo.");
      const total = p.arquivos.length;
      const corpos = await baixarTodos(p.arquivos, async (_a, corpo) => new Uint8Array(await corpo.arrayBuffer()), (n) => setAndamento(`Baixando os arquivos: ${n} de ${total}…`));
      setAndamento("Montando o zip…");
      const { zipSync } = await import("fflate");
      // Foto e PDF já vêm comprimidos: guarda sem comprimir de novo, que é bem mais rápido.
      const conteudo = zipSync(Object.fromEntries(p.arquivos.map((a, i) => [a.caminho, [corpos[i], { level: 0 }]])));
      salvar(new Blob([conteudo as BlobPart], { type: "application/zip" }), `${p.nome} - arquivos.zip`);
    });

  const ocupado = !!andamento;
  return (
    <div className="baixar">
      <div className="botoes">
        <button type="button" className="botao secundario" disabled={ocupado} onClick={() => void pdf()}>
          Baixar PDF
        </button>
        <button type="button" className="botao secundario" disabled={ocupado} onClick={() => void zip()}>
          Baixar arquivos (zip)
        </button>
        {andamento && <span className="mudo">{andamento}</span>}
      </div>
      {erro && <Aviso tom="erro">{erro}</Aviso>}
    </div>
  );
}
