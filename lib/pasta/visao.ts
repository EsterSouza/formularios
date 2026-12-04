import { NextResponse } from "next/server";
import { lerArquivos } from "./arquivos";
import { calcularPendencias, paraCliente } from "./pendencias";
import { ENVIADA, type RespostaPasta } from "./acesso";

/** Tamanho máximo do JSON da resposta. A rubrica não vai nele: é arquivo. */
export const TAMANHO_MAXIMO_RESPOSTA = 200 * 1024;

/** Os dados gravados, sem a versão `_v` (ela mora em `versaoDados`). */
export function lerResposta(valor: unknown): Record<string, unknown> {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return {};
  const { _v: _versao, ...resto } = valor as Record<string, unknown>;
  void _versao;
  return resto;
}

/** Depois que a produção começa (o PastaVISA avisa), a cliente só lê. */
export const formularioTravado = (r: Pick<RespostaPasta, "travadaEm">) => !!r.travadaEm;

/**
 * Depois de enviado, o formulário fica trancado: para editar, a cliente pede em
 * `POST .../liberar`. Nas 24 h seguintes ao envio basta o link (pedido da Ester em 03/12);
 * depois, só com o CPF da compra, porque o link pode ter sido repassado.
 */
export const formularioEnviado = (r: Pick<RespostaPasta, "estado">) => r.estado === ENVIADA;

export const EDICAO_LIVRE_MS = 24 * 60 * 60 * 1000;

/** Até quando o formulário enviado se libera só com o link; null se já passou. */
export function edicaoLivreAte(r: Pick<RespostaPasta, "estado" | "enviadaEm" | "travadaEm">, agora = Date.now()): Date | null {
  if (r.estado !== ENVIADA || r.travadaEm || !r.enviadaEm) return null;
  const ate = r.enviadaEm.getTime() + EDICAO_LIVRE_MS;
  return ate > agora ? new Date(ate) : null;
}

/** E-mail da compra ou, se a compra veio sem, o e-mail comercial que a cliente informou. */
export function emailDaCliente(r: Pick<RespostaPasta, "dados" | "convite">): string | null {
  if (r.convite.email) return r.convite.email;
  const cad = (lerResposta(r.dados).cad ?? {}) as Record<string, unknown>;
  return typeof cad.email === "string" && cad.email.trim() ? cad.email.trim().slice(0, 200) : null;
}

export const dadosDaCompra = (r: RespostaPasta) => ({ versao: r.convite.produto, temCpf: !!r.convite.cpfHash, temEmail: !!r.convite.email });

export const bloqueadoAte = (r: RespostaPasta) =>
  r.convite.liberarBloqueadoAte && r.convite.liberarBloqueadoAte.getTime() > Date.now() ? r.convite.liberarBloqueadoAte : null;

/**
 * O que a tela da cliente recebe. Sem as referências do Storage (só nome, tipo e tamanho de cada
 * arquivo), sem os avisos internos da Ester, sem o e-mail da compra e com o CPF só mascarado; o
 * HMAC e o cifrado nunca saem do servidor. O estado vai como a tela do PastaVISA conhece:
 * "rascunho" ou "enviada"; `_v` é a versão gravada (duas abas não se apagam sem aviso).
 */
export function visaoPublica(r: RespostaPasta) {
  const resposta = lerResposta(r.dados);
  const arquivos = lerArquivos(r.arquivos);
  const rascunho = r.estado !== ENVIADA;
  return {
    estado: rascunho ? "rascunho" : ENVIADA,
    travado: formularioTravado(r),
    // A máscara só aparece enquanto a cliente preenche (é quando ela confere).
    // Compra pelo link direto do banco vem sem e-mail e sem CPF: a tela pede os dois. O e-mail
    // da compra não vai para a tela, só se ele existe.
    compra: {
      nome: r.convite.nome,
      versao: r.convite.produto,
      cpf: rascunho ? r.convite.cpfMascara : null,
      temCpf: !!r.convite.cpfHash,
      temEmail: !!r.convite.email,
      // Link fixo: nome e e-mail foram digitados por ela, não vieram da compra.
      fixo: r.convite.origem === "link-fixo",
    },
    liberacao: { comCpf: !!r.convite.cpfHash, livreAte: edicaoLivreAte(r), bloqueadoAte: bloqueadoAte(r) },
    resposta: { ...resposta, _v: r.versaoDados },
    arquivos: Object.fromEntries(
      Object.entries(arquivos).map(([chave, lista]) => [chave, lista.map(({ nome, tipo, tamanho, em }) => ({ nome, tipo, tamanho, em }))])
    ),
    pendencias: paraCliente(calcularPendencias(resposta, arquivos, dadosDaCompra(r))),
    salvoEm: r.atualizadaEm,
    enviadoEm: r.enviadaEm,
    expiraEm: r.convite.expiraEm,
  };
}

/** 409 de formulário enviado: a tela mostra o pedido de CPF para corrigir. */
export const jaEnviado = () =>
  NextResponse.json(
    { enviado: true, error: "Seu formulário já foi enviado. Para corrigir, confirme o CPF da compra." },
    { status: 409, headers: { "Cache-Control": "no-store" } }
  );

export const emProducao = () =>
  NextResponse.json({ error: "A produção da sua pasta já começou." }, { status: 409, headers: { "Cache-Control": "no-store" } });
