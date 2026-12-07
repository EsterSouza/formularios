import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { abrirConvite, jaEnviada, limitar, naoEncontrado, recusaEnviada, SEM_CACHE, type Aberto } from "@/lib/acesso";
import { createSignedStorageUpload, deleteFormularioFile, saveStorageBuffer, storageDriver } from "@/lib/armazenamento";
import { campoDeArquivo, conferirAnexo } from "@/lib/anexos";
import { caminhoArquivo, lerArquivos, TAMANHO_MAXIMO_DIRETO_NA_ROTA, type ArquivoFormulario } from "@/lib/pasta/arquivos";
import { limparDados } from "@/lib/regras";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: { token: string } };

const falha = (texto: string, status = 400) => NextResponse.json({ error: texto }, { status, headers: SEM_CACHE });
const log = (erro: unknown) => console.error(JSON.stringify({ rota: "f-arquivo", status: 500, erro: erro instanceof Error ? erro.name : typeof erro }));

/**
 * Sobe um arquivo de um campo `arquivo`. Dois caminhos, como na pasta:
 * - multipart (`chave` + `arquivo`, até 4 MB): o servidor grava no Storage;
 * - JSON (`chave`, `nome`, `tipo`, `tamanho`): com Supabase, devolve um upload assinado para o
 *   navegador mandar direto, sem o limite da Vercel (planta pesada).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const limite = limitar(req, "f-arquivo", 40);
  if (limite) return limite;
  try {
    const aberto = await abrirConvite(params.token);
    if (!aberto) return naoEncontrado();
    if (jaEnviada(aberto.convite.resposta?.estado)) return recusaEnviada();
    const respostaId = await garantirResposta(aberto);

    if ((req.headers.get("content-type") || "").startsWith("multipart/form-data")) {
      const dados = await req.formData().catch(() => null);
      const chave = dados?.get("chave");
      const arquivo = dados?.get("arquivo");
      if (!(arquivo instanceof File)) return falha("Arquivo ausente.");
      if (arquivo.size > TAMANHO_MAXIMO_DIRETO_NA_ROTA) return falha("Arquivo grande demais para este envio.", 413);
      const recusa = conferirAnexo(aberto.definicao, await arquivosDe(respostaId), chave, arquivo.type, arquivo.size);
      if (recusa) return falha(recusa);
      const ref = await saveStorageBuffer(caminhoArquivo(respostaId, chave as string, arquivo.name), Buffer.from(await arquivo.arrayBuffer()), arquivo.type);
      const registro = { ref, nome: arquivo.name.slice(-120), tipo: arquivo.type, tamanho: arquivo.size, em: new Date().toISOString() };
      if ((await anotar(aberto, respostaId, chave as string, registro)) === null) {
        await deleteFormularioFile(ref);
        return falha("Limite de arquivos atingido.");
      }
      return NextResponse.json({ mode: "multipart" }, { headers: SEM_CACHE });
    }

    if (storageDriver() !== "supabase") return NextResponse.json({ mode: "multipart" }, { headers: SEM_CACHE });
    const corpo = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const { chave, nome, tipo, tamanho } = corpo ?? {};
    if (typeof nome !== "string" || !nome.trim()) return falha("Nome do arquivo ausente.");
    const recusa = conferirAnexo(aberto.definicao, await arquivosDe(respostaId), chave, tipo, tamanho);
    if (recusa) return falha(recusa);
    const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
    if (!supabaseUrl || !supabaseAnonKey) return falha("Envio de arquivo indisponível agora.", 503);
    const assinado = await createSignedStorageUpload(caminhoArquivo(respostaId, chave as string, nome));
    const registro = { ref: assinado.ref, nome: nome.slice(-120), tipo: tipo as string, tamanho: tamanho as number, em: new Date().toISOString() };
    const indice = await anotar(aberto, respostaId, chave as string, registro);
    if (indice === null) return falha("Limite de arquivos atingido.");
    return NextResponse.json(
      { mode: "direct", indice, supabaseUrl, supabaseAnonKey, bucket: assinado.bucket, path: assinado.path, token: assinado.token },
      { headers: SEM_CACHE }
    );
  } catch (erro) {
    log(erro);
    return falha("Não conseguimos receber o arquivo. Tente de novo.", 500);
  }
}

/** Apaga um arquivo mandado errado: chave, posição e nome têm de bater. O caminho nunca sai daqui. */
export async function DELETE(req: NextRequest, { params }: Params) {
  const limite = limitar(req, "f-arquivo", 40);
  if (limite) return limite;
  try {
    const aberto = await abrirConvite(params.token);
    if (!aberto) return naoEncontrado();
    const resposta = aberto.convite.resposta;
    if (jaEnviada(resposta?.estado)) return recusaEnviada();
    const corpo = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const { chave, indice, nome } = corpo ?? {};
    if (!resposta || !campoDeArquivo(aberto.definicao, chave) || typeof indice !== "number" || typeof nome !== "string") {
      return falha("Arquivo inválido.");
    }
    for (let tentativa = 0; tentativa < 8; tentativa++) {
      const atual = await prisma.resposta.findUnique({ where: { id: resposta.id }, select: { arquivos: true, versaoArquivos: true } });
      if (!atual) return naoEncontrado();
      const arquivos = lerArquivos(atual.arquivos);
      const lista = Object.hasOwn(arquivos, chave) ? arquivos[chave] : [];
      const alvo = lista[indice];
      if (!alvo || alvo.nome !== nome) return falha("Este arquivo já foi apagado.", 404);
      const resto = lista.filter((_, i) => i !== indice);
      const novos = { ...arquivos, [chave]: resto };
      if (!resto.length) delete novos[chave];
      const { count } = await prisma.resposta.updateMany({
        where: { id: resposta.id, versaoArquivos: atual.versaoArquivos, estado: { not: "enviada" } },
        data: { arquivos: JSON.parse(JSON.stringify(novos)), versaoArquivos: atual.versaoArquivos + 1, estado: "parcial" },
      });
      if (count === 1) {
        await Promise.resolve(deleteFormularioFile(alvo.ref)).catch(log);
        return NextResponse.json({ ok: true }, { headers: SEM_CACHE });
      }
    }
    throw new Error("Concorrência ao apagar arquivo");
  } catch (erro) {
    log(erro);
    return falha("Não conseguimos apagar o arquivo. Tente de novo.", 500);
  }
}

const arquivosDe = async (id: string) =>
  lerArquivos((await prisma.resposta.findUnique({ where: { id }, select: { arquivos: true } }))?.arquivos);

/**
 * O arquivo pode chegar antes do primeiro rascunho salvo: cria a resposta com `versaoDados` 0,
 * e o primeiro salvamento da tela (que leu 0) continua valendo.
 */
async function garantirResposta(aberto: Aberto): Promise<string> {
  if (aberto.convite.resposta) return aberto.convite.resposta.id;
  try {
    const nova = await prisma.resposta.create({
      data: {
        formularioId: aberto.convite.formularioId,
        versaoId: aberto.versao.id,
        conviteId: aberto.convite.id,
        dados: JSON.parse(JSON.stringify(limparDados(aberto.definicao, aberto.convite.preenchido ?? {}))),
        versaoDados: 0,
      },
    });
    return nova.id;
  } catch {
    // Outro pedido criou ao mesmo tempo.
    const existente = await prisma.resposta.findUnique({ where: { conviteId: aberto.convite.id }, select: { id: true } });
    if (!existente) throw new Error("Resposta não criada");
    return existente.id;
  }
}

/** Grava a referência sem perder a de outro envio simultâneo. Mexer em arquivo reabre o envio. */
/** Devolve a posição do arquivo na lista do campo, ou null se passou do limite. */
async function anotar(aberto: Aberto, id: string, chave: string, registro: ArquivoFormulario): Promise<number | null> {
  for (let tentativa = 0; tentativa < 8; tentativa++) {
    const atual = await prisma.resposta.findUnique({ where: { id }, select: { arquivos: true, versaoArquivos: true } });
    if (!atual) return null;
    const arquivos = lerArquivos(atual.arquivos);
    if (conferirAnexo(aberto.definicao, arquivos, chave, registro.tipo, registro.tamanho)) return null;
    const lista = Object.hasOwn(arquivos, chave) ? arquivos[chave] : [];
    const { count } = await prisma.resposta.updateMany({
      where: { id, versaoArquivos: atual.versaoArquivos, estado: { not: "enviada" } },
      data: { arquivos: JSON.parse(JSON.stringify({ ...arquivos, [chave]: [...lista, registro] })), versaoArquivos: atual.versaoArquivos + 1, estado: "parcial" },
    });
    if (count === 1) return lista.length;
  }
  throw new Error("Concorrência ao anotar arquivo");
}
