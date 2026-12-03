import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createSignedStorageUpload, deleteFormularioFile, saveStorageBuffer, storageDriver } from "@/lib/armazenamento";
import { limitar, logFormulario, naoEncontrado, PARCIAL, respostaPorToken, SEM_CACHE, type RespostaPasta } from "@/lib/pasta/acesso";
import {
  caminhoArquivo,
  chaveValida,
  conferirArquivo,
  lerArquivos,
  registrarArquivo,
  TAMANHO_MAXIMO_DIRETO_NA_ROTA,
  type ArquivoFormulario,
} from "@/lib/pasta/arquivos";
import { emProducao, formularioEnviado, formularioTravado, jaEnviado } from "@/lib/pasta/visao";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: { token: string } };

/**
 * Sobe um arquivo da cliente. Dois caminhos:
 * - multipart (`chave` + `arquivo`, até 4 MB): o servidor grava no Storage;
 * - JSON (`chave`, `nome`, `tipo`, `tamanho`): com Supabase, devolve um upload assinado para o
 *   navegador mandar direto, sem passar pelo limite da Vercel.
 * Nos dois, o caminho nasce aqui, debaixo de `storage/formularios/<id da resposta>/`.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const limite = limitar(req, "arquivo");
  if (limite) return limite;
  let respostaId: string | undefined;
  try {
    const resposta = await respostaPorToken(params.token);
    if (!resposta) return naoEncontrado();
    respostaId = resposta.id;
    if (formularioTravado(resposta)) return emProducao();
    if (formularioEnviado(resposta)) return jaEnviado();

    if ((req.headers.get("content-type") || "").startsWith("multipart/form-data")) {
      return await receberNaRota(req, resposta);
    }
    return await prepararUploadDireto(req, resposta);
  } catch (erro) {
    logFormulario("arquivo", 500, erro, respostaId);
    return NextResponse.json({ error: "Não conseguimos receber o arquivo. Tente de novo." }, { status: 500 });
  }
}

/**
 * Apaga um arquivo que a cliente mandou errado. Ela informa a chave, a posição na lista e o nome
 * (os dois têm de bater); a referência do Storage nunca sai daqui. A assinatura não se apaga:
 * assinar de novo substitui.
 */
export async function DELETE(req: NextRequest, { params }: Params) {
  const limite = limitar(req, "arquivo");
  if (limite) return limite;
  let respostaId: string | undefined;
  try {
    const resposta = await respostaPorToken(params.token);
    if (!resposta) return naoEncontrado();
    respostaId = resposta.id;
    if (formularioTravado(resposta)) return emProducao();
    if (formularioEnviado(resposta)) return jaEnviado();
    const corpo = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const { chave, indice, nome } = corpo ?? {};
    if (!chaveValida(chave) || chave === "rubrica" || typeof indice !== "number" || typeof nome !== "string") {
      return NextResponse.json({ error: "Arquivo inválido." }, { status: 400 });
    }
    for (let tentativa = 0; tentativa < 8; tentativa++) {
      const atual = await prisma.resposta.findUnique({
        where: { id: resposta.id },
        select: { arquivos: true, versaoArquivos: true, estado: true, travadaEm: true },
      });
      if (!atual) return naoEncontrado();
      if (atual.travadaEm) return emProducao();
      if (atual.estado !== PARCIAL) return jaEnviado();
      const arquivos = lerArquivos(atual.arquivos);
      const lista = arquivos[chave] ?? [];
      const alvo = lista[indice];
      if (!alvo || alvo.nome !== nome) return NextResponse.json({ error: "Este arquivo já foi apagado." }, { status: 404 });
      const resto = lista.filter((_, i) => i !== indice);
      const novos = { ...arquivos, [chave]: resto };
      if (!resto.length) delete novos[chave];
      const { count } = await prisma.resposta.updateMany({
        where: { id: resposta.id, versaoArquivos: atual.versaoArquivos, estado: PARCIAL, travadaEm: null },
        data: { arquivos: JSON.parse(JSON.stringify(novos)), versaoArquivos: atual.versaoArquivos + 1 },
      });
      if (count === 1) {
        // O registro já saiu; se o Storage falhar, sobra só o arquivo órfão, e o log avisa.
        await Promise.resolve(deleteFormularioFile(alvo.ref)).catch((erro) => logFormulario("arquivo", 500, erro, respostaId));
        return NextResponse.json({ ok: true }, { headers: SEM_CACHE });
      }
    }
    throw new Error("Concorrência ao apagar arquivo do formulário");
  } catch (erro) {
    logFormulario("arquivo", 500, erro, respostaId);
    return NextResponse.json({ error: "Não conseguimos apagar o arquivo. Tente de novo." }, { status: 500 });
  }
}

async function receberNaRota(req: NextRequest, resposta: RespostaPasta) {
  const dados = await req.formData().catch(() => null);
  const chave = dados?.get("chave");
  const arquivo = dados?.get("arquivo");
  if (!(arquivo instanceof File)) return NextResponse.json({ error: "Arquivo ausente." }, { status: 400 });
  if (arquivo.size > TAMANHO_MAXIMO_DIRETO_NA_ROTA) {
    return NextResponse.json({ error: "Arquivo grande demais para este envio." }, { status: 413 });
  }
  const recusa = conferirArquivo(lerArquivos(resposta.arquivos), chave, arquivo.type, arquivo.size);
  if (recusa) return NextResponse.json({ error: recusa }, { status: 400 });

  const caminho = caminhoArquivo(resposta.id, chave as string, arquivo.name);
  const ref = await saveStorageBuffer(caminho, Buffer.from(await arquivo.arrayBuffer()), arquivo.type);
  const registro = { ref, nome: arquivo.name.slice(-120), tipo: arquivo.type, tamanho: arquivo.size, em: new Date().toISOString() };
  const anotado = await anotar(resposta.id, chave as string, registro);
  if (anotado !== "ok") {
    // Outro envio simultâneo encheu o limite, ou o formulário foi enviado no meio: o arquivo já
    // gravado não fica órfão.
    await deleteFormularioFile(ref);
    if (anotado === "enviado") return jaEnviado();
    return NextResponse.json({ error: "Limite de arquivos atingido." }, { status: 400 });
  }
  return NextResponse.json({ mode: "multipart", arquivo: semRef(registro) }, { headers: SEM_CACHE });
}

async function prepararUploadDireto(req: NextRequest, resposta: RespostaPasta) {
  if (storageDriver() !== "supabase") return NextResponse.json({ mode: "multipart" }, { headers: SEM_CACHE });

  const corpo = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const { chave, nome, tipo, tamanho } = corpo ?? {};
  if (typeof nome !== "string" || !nome.trim()) return NextResponse.json({ error: "Nome do arquivo ausente." }, { status: 400 });
  const recusa = conferirArquivo(lerArquivos(resposta.arquivos), chave, tipo, tamanho);
  if (recusa) return NextResponse.json({ error: recusa }, { status: 400 });

  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.json({ error: "Envio de arquivo indisponível agora." }, { status: 503 });
  }

  const assinado = await createSignedStorageUpload(caminhoArquivo(resposta.id, chave as string, nome));
  // Anotado já na assinatura; o envio confere no Storage que o arquivo chegou antes de aceitar
  // foto, logo ou rubrica como entregue.
  const registro = { ref: assinado.ref, nome: nome.slice(-120), tipo: tipo as string, tamanho: tamanho as number, em: new Date().toISOString() };
  const anotado = await anotar(resposta.id, chave as string, registro);
  if (anotado === "enviado") return jaEnviado();
  if (anotado !== "ok") return NextResponse.json({ error: "Limite de arquivos atingido." }, { status: 400 });
  return NextResponse.json(
    { mode: "direct", supabaseUrl, supabaseAnonKey, bucket: assinado.bucket, path: assinado.path, token: assinado.token },
    { headers: SEM_CACHE }
  );
}

/**
 * Grava a referência sem perder a de outro envio simultâneo (a cliente escolhe várias fotos de
 * uma vez): só escreve se `versaoArquivos` não mudou desde a leitura. Só grava em rascunho:
 * formulário enviado no meio do upload não recebe arquivo.
 */
async function anotar(id: string, chave: string, registro: ArquivoFormulario): Promise<"ok" | "limite" | "enviado"> {
  for (let tentativa = 0; tentativa < 8; tentativa++) {
    const atual = await prisma.resposta.findUnique({
      where: { id },
      select: { arquivos: true, versaoArquivos: true, estado: true, travadaEm: true },
    });
    if (!atual) return "limite";
    if (atual.estado !== PARCIAL || atual.travadaEm) return "enviado";
    const arquivos = lerArquivos(atual.arquivos);
    if (conferirArquivo(arquivos, chave, registro.tipo, registro.tamanho)) return "limite";
    const { count } = await prisma.resposta.updateMany({
      where: { id, versaoArquivos: atual.versaoArquivos, estado: PARCIAL, travadaEm: null },
      data: { arquivos: JSON.parse(JSON.stringify(registrarArquivo(arquivos, chave, registro))), versaoArquivos: atual.versaoArquivos + 1 },
    });
    if (count === 1) return "ok";
  }
  throw new Error("Concorrência ao anotar arquivo do formulário");
}

const semRef = ({ nome, tipo, tamanho, em }: ArquivoFormulario) => ({ nome, tipo, tamanho, em });
