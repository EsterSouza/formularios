/**
 * Link fixo da Pasta Personalizada (03/12/2026, decisão da Ester): um endereço só,
 * formularios.treinavisa.com.br/pasta, igual para todas as clientes. A cliente digita nome, e-mail
 * e CPF ou CNPJ e o formulário dela nasce na hora.
 *
 * Regras:
 * - um formulário por CPF ou CNPJ: com o mesmo e-mail, reabre o dela; com outro, pede para falar
 *   no WhatsApp;
 * - limite por IP (`comecar` em acesso.ts) e um teto de formulários novos por dia;
 * - o formulário se liga sozinho à venda paga do ERP quando o e-mail bate com uma venda só;
 * - sem venda ligada, o envio fica parado ("aguardando_venda") até a Ester confirmar o pagamento
 *   no painel: a pasta só entra em produção depois disso.
 */

import http from "node:http";
import https from "node:https";
import { prisma } from "@/lib/prisma";
import { PASTA, type RespostaPasta } from "./acesso";
import { hashesCpf, soDigitos } from "./cpf";
import { codigoAberto } from "./linkGuardado";

type LinkGuardado = Parameters<typeof codigoAberto>[0];

export const ORIGEM_FIXO = "link-fixo";
/** Formulários novos pelo link fixo em 24 horas; passou disso, a cliente fala no WhatsApp. */
export const TETO_DO_DIA = 30;
/** Evento de envio parado até a venda ser ligada ou confirmada. */
export const AGUARDANDO_VENDA = "aguardando_venda";

export const semVenda = (r: Pick<RespostaPasta, "convite">) => r.convite.origem === ORIGEM_FIXO && !r.convite.refExterna;

export async function passouDoTeto(agora = new Date()): Promise<boolean> {
  const desde = new Date(agora.getTime() - 24 * 60 * 60 * 1000);
  const n = await prisma.convite.count({ where: { origem: ORIGEM_FIXO, criadoEm: { gt: desde } } });
  return n >= TETO_DO_DIA;
}

/**
 * Onde procurar repetição: na mesma pasta (a da Ester e a de alimentação são separadas; a mesma
 * cliente pode comprar as duas). Sem o id, em todas as pastas.
 */
const naPasta = (formularioId?: string) => (formularioId ? { formularioId } : { formulario: { especial: PASTA } });

/** Já existe formulário (não revogado) da pasta com este CPF, fora o convite `exceto`. */
export async function cpfJaUsado(cpf: string, exceto?: string, formularioId?: string): Promise<boolean> {
  const c = await prisma.convite.findFirst({
    where: { cpfHash: { in: hashesCpf(cpf) }, revogadoEm: null, ...naPasta(formularioId), ...(exceto ? { id: { not: exceto } } : {}) },
    select: { id: true },
  });
  return !!c;
}

/** O mesmo, pelo HMAC já gravado (no envio, quando o CPF em claro não está mais aqui). */
export async function hashCpfJaUsado(cpfHash: string, exceto: string, formularioId?: string): Promise<boolean> {
  const c = await prisma.convite.findFirst({
    where: { cpfHash, revogadoEm: null, ...naPasta(formularioId), id: { not: exceto } },
    select: { id: true },
  });
  return !!c;
}

/** Já existe formulário (não revogado) da pasta com este CNPJ, fora a resposta `exceto`. */
export async function cnpjJaUsado(cnpj: unknown, exceto?: string, formularioId?: string): Promise<boolean> {
  const d = soDigitos(cnpj);
  if (d.length !== 14) return false;
  const respostas = await prisma.resposta.findMany({
    where: { ...naPasta(formularioId), convite: { is: { revogadoEm: null } }, ...(exceto ? { id: { not: exceto } } : {}) },
    select: { dados: true },
  });
  return respostas.some((r) => soDigitos((r.dados as { cad?: { cnpj?: unknown } } | null)?.cad?.cnpj) === d);
}

/**
 * Quem fechou a página e voltou pelo link fixo (07/12/2026): com o mesmo e-mail e o mesmo CPF ou
 * CNPJ, devolve o código do link dela, para continuar de onde parou. Documento igual com outro
 * e-mail não abre nada (segue o aviso de repetido). Sem cópia guardada do link, também não.
 */
export async function codigoParaVoltar(documento: string, email: string, formularioId: string): Promise<string | null> {
  const vivo = { revogadoEm: null, email };
  const campos = { tokenCifrado: true, revogadoEm: true, expiraEm: true } as const;
  let achados: LinkGuardado[];
  if (documento.length === 11) {
    achados = await prisma.convite.findMany({ where: { ...vivo, formularioId, cpfHash: { in: hashesCpf(documento) } }, select: campos });
  } else {
    const respostas = await prisma.resposta.findMany({
      where: { formularioId, convite: { is: vivo } },
      select: { dados: true, convite: { select: campos } },
    });
    achados = respostas
      .filter((r) => soDigitos((r.dados as { cad?: { cnpj?: unknown } } | null)?.cad?.cnpj) === documento)
      .flatMap((r) => (r.convite ? [r.convite] : []));
  }
  for (const c of achados) {
    const codigo = codigoAberto(c);
    if (codigo) return codigo;
  }
  return null;
}

/* ------------------------------------------------------------------ *
 * Venda do ERP
 * ------------------------------------------------------------------ */

type Venda = { id: string; status: string; email: string; versao: string };
type RespostaErp = { status: number; corpo: string };

/**
 * Pedido ao ERP pelo node:https. O fetch do Node manda `Sec-Fetch-Mode: cors` como um navegador,
 * e o ERP recusa com 401 tudo que parece navegador, mesmo com a chave certa (08/12/2026: por isso
 * nenhuma cliente do link fixo tinha sido ligada à venda sozinha). Os testes trocam `pedir`.
 */
export const transporteErp = {
  pedir(url: string, metodo: "GET" | "POST", headers: Record<string, string>): Promise<RespostaErp> {
    return new Promise((resolver, rejeitar) => {
      const alvo = new URL(url);
      const req = (alvo.protocol === "http:" ? http : https).request(alvo, { method: metodo, headers, timeout: 10_000 }, (res) => {
        let corpo = "";
        res.setEncoding("utf8");
        res.on("data", (parte: string) => (corpo += parte));
        res.on("end", () => resolver({ status: res.statusCode ?? 502, corpo }));
        res.on("error", rejeitar);
      });
      req.on("timeout", () => req.destroy(new Error("ERP demorou demais")));
      req.on("error", rejeitar);
      req.end();
    });
  },
};

function erp() {
  const url = process.env.ERP_URL?.trim().replace(/\/$/, "");
  const chave = process.env.ERP_CHAVE?.trim();
  return url && chave ? { url, headers: { Authorization: `Bearer ${chave}`, Accept: "application/json" } } : null;
}

/** Avisa o ERP que a venda já tem formulário (sai da fila de "sem link"). Falha não atrapalha. */
export async function marcarNoErp(vendaId: string): Promise<void> {
  const e = erp();
  if (!e) return;
  await transporteErp.pedir(`${e.url}/api/integracao/pastas/${encodeURIComponent(vendaId)}/enviado`, "POST", e.headers).catch(() => undefined);
}

/**
 * Liga o convite à venda paga do ERP cujo e-mail é o da cliente. Só liga com uma venda só: duas
 * vendas no mesmo e-mail a Ester resolve no painel. Sem `ERP_URL` e `ERP_CHAVE`, não faz nada.
 * Devolve true se ligou.
 */
export async function ligarVenda(conviteId: string, email: string | null | undefined): Promise<boolean> {
  const e = erp();
  const alvo = email?.trim().toLowerCase();
  if (!e || !alvo) return false;
  try {
    const res = await transporteErp.pedir(`${e.url}/api/integracao/pastas?email=${encodeURIComponent(alvo)}`, "GET", e.headers);
    if (res.status !== 200) {
      console.error(JSON.stringify({ rota: "erp/vendas", status: res.status }));
      return false;
    }
    const { itens } = JSON.parse(res.corpo) as { itens?: Venda[] };
    // O ERP já buscou pelo e-mail (normalizado, em todas as identidades da pessoa).
    const vendas = (itens ?? []).filter((v) => v.status === "paga");
    if (vendas.length !== 1) return false;
    const venda = vendas[0];
    const atual = await prisma.convite.findUnique({ where: { id: conviteId }, select: { produto: true } });
    // A mesma venda em dois convites: o índice único recusa e o segundo fica para a Ester.
    const { count } = await prisma.convite.updateMany({
      where: { id: conviteId, refExterna: null },
      data: { refExterna: venda.id, produto: atual?.produto || venda.versao || null },
    });
    if (!count) return false;
    await marcarNoErp(venda.id);
    return true;
  } catch (erro) {
    console.error(JSON.stringify({ rota: "erp/vendas", status: 500, erro: erro instanceof Error ? erro.name : typeof erro }));
    return false;
  }
}

/**
 * Ao abrir a lista do painel, tenta de novo ligar quem está "Sem venda" (08/12/2026: a cliente
 * começa logo depois de pagar, antes de a venda chegar ao ERP). Quem já enviou e esperava a venda
 * volta para a fila do PastaVISA. Devolve os ids das respostas ligadas.
 */
export async function ligarVendasPendentes(
  respostas: Array<Pick<RespostaPasta, "id" | "convite">>
): Promise<Set<string>> {
  const ligadas = new Set<string>();
  if (!erp()) return ligadas;
  const alvos = respostas.filter((r) => semVenda(r) && r.convite.email).slice(0, 20);
  await Promise.all(
    alvos.map(async (r) => {
      if (!(await ligarVenda(r.convite.id, r.convite.email))) return;
      ligadas.add(r.id);
      await prisma.evento.updateMany({ where: { respostaId: r.id, situacao: AGUARDANDO_VENDA }, data: { situacao: "pendente" } });
    })
  );
  return ligadas;
}
