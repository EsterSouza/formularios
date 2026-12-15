/**
 * Avisos para a equipe quando uma cliente ENVIA um formulário (15/12/2026, pedido da Ester). Rascunho
 * não avisa. Cada pessoa ou navegador cadastrado em "Avisos" (`Avisado`) vira um `Evento` próprio
 * (destino `aviso`), para um canal fora do ar não segurar os outros.
 *
 * - push: direto ao serviço do navegador, com as chaves VAPID tiradas do segredo do servidor;
 * - e-mail: pela caixa do PastaVISA (`POST {PASTAVISA_URL}/api/integracao/aviso`);
 * - WhatsApp: pelo Hermes (`POST {HERMES_API_URL}/v1/conversations`), a mesma porta dos avisos de
 *   tarefa do ERP. Sem as variáveis HERMES_*, o aviso espera e vence.
 *
 * Só vão o nome da cliente, o formulário e o link do painel. Nunca as respostas.
 */

import crypto from "node:crypto";
import { generateRequestDetails } from "web-push";
import { prisma } from "@/lib/prisma";
import { CATALOGO } from "@/lib/catalogo";
import { SITE_FORMULARIOS } from "@/lib/n8n";

export const DESTINO_AVISO = "aviso";
const PAINEL = `https://${SITE_FORMULARIOS}`;
/** Aviso velho só confunde: depois de dois dias, não sai mais. */
const VENCE_EM = 2 * 24 * 60 * 60 * 1000;
const MAXIMO_TENTATIVAS = 10;

export const QUAIS = ["todos", "alimentacao", "demais"] as const;
export type Canal = "push" | "email" | "whatsapp";
type Aviso = { cliente: string; formulario: string; detalhe: string; caminho: string };
type Resultado = { status: number; erro?: string };

const interessa = (quais: string, slug: string) => quais === "todos" || (quais === "alimentacao") === slug.includes("alimentacao");

/** Põe na fila um aviso para cada pessoa cadastrada. Nunca derruba o envio da cliente. */
export async function criarAvisos(e: { respostaId: string; slug: string; formulario?: string; cliente: string | null; detalhe: string; caminho: string }): Promise<void> {
  try {
    const avisados = (await prisma.avisado.findMany()).filter((a) => interessa(a.quais, e.slug));
    if (!avisados.length) return;
    const payload: Aviso = {
      cliente: e.cliente?.trim().slice(0, 120) || "Cliente sem nome",
      formulario: CATALOGO.find((f) => f.slug === e.slug)?.nome ?? e.formulario ?? "Formulário",
      detalhe: e.detalhe.slice(0, 200),
      caminho: e.caminho,
    };
    await prisma.evento.createMany({ data: avisados.map((a) => ({ tipo: `aviso:${a.id}`, respostaId: e.respostaId, destino: DESTINO_AVISO, payload })) });
  } catch (erro) {
    console.error(JSON.stringify({ rota: "avisos/criar", erro: erro instanceof Error ? erro.name : typeof erro }));
  }
}

/** Entrega o que está na fila de avisos. */
export async function entregarAvisos(fetcher: typeof fetch = fetch): Promise<void> {
  const eventos = await prisma.evento.findMany({ where: { destino: DESTINO_AVISO, situacao: "pendente" }, orderBy: { criadoEm: "asc" }, take: 50 });
  if (!eventos.length) return;
  const avisados = new Map((await prisma.avisado.findMany()).map((a) => [a.id, a]));
  await Promise.all(
    eventos.map(async (ev) => {
      const avisado = avisados.get(ev.tipo.slice("aviso:".length));
      const fechar = (situacao: string, ultimoErro: string | null) =>
        prisma.evento.updateMany({ where: { id: ev.id }, data: { situacao, ultimoErro, ...(situacao === "entregue" ? { entregueEm: new Date() } : {}) } });
      if (!avisado) return fechar("recusado", "pessoa retirada");
      if (Date.now() - ev.criadoEm.getTime() > VENCE_EM) return fechar("recusado", "vencido");
      if (!canalLigado(avisado.canal as Canal)) return;
      // Duas telas abertas ao mesmo tempo: só quem conta a tentativa manda.
      const { count } = await prisma.evento.updateMany({ where: { id: ev.id, situacao: "pendente", tentativas: ev.tentativas }, data: { tentativas: ev.tentativas + 1 } });
      if (!count) return;
      const r = await enviarAviso(avisado, ev.payload as Aviso, ev.id, fetcher);
      if (r.status >= 200 && r.status < 300) return fechar("entregue", null);
      // O navegador cancelou a inscrição: sai da lista.
      if (avisado.canal === "push" && (r.status === 404 || r.status === 410)) await prisma.avisado.deleteMany({ where: { id: avisado.id } });
      const desiste = (r.status >= 400 && r.status < 500 && ![401, 403, 408, 409, 429].includes(r.status)) || ev.tentativas + 1 >= MAXIMO_TENTATIVAS;
      return fechar(desiste ? "recusado" : "pendente", r.erro ?? `HTTP ${r.status}`);
    })
  );
}

/** Manda um aviso agora; também serve ao botão "Mandar teste". */
export async function enviarAviso(a: { canal: string; destino: string; nome: string; chaves: unknown }, aviso: Aviso, chave: string, fetcher: typeof fetch = fetch): Promise<Resultado> {
  try {
    if (a.canal === "push") return await porPush(a, aviso, fetcher);
    if (a.canal === "email") return await porEmail(a.destino, aviso, fetcher);
    return await porWhatsApp(a, aviso, chave, fetcher);
  } catch (e) {
    return { status: 0, erro: e instanceof Error ? e.name : "erro" };
  }
}

export function canalLigado(canal: Canal): boolean {
  const tem = (...nomes: string[]) => nomes.every((n) => !!process.env[n]?.trim());
  if (canal === "push") return !!chavesVapid();
  if (canal === "email") return tem("PASTAVISA_URL", "PASTAVISA_INTEGRACAO_CHAVE");
  return tem("HERMES_API_URL", "HERMES_API_TOKEN", "HERMES_CANAL_NOTIFICACOES");
}

const postar = (url: string, headers: Record<string, string>, corpo: unknown, fetcher: typeof fetch) =>
  fetcher(url, { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(20_000), cache: "no-store" });

async function porEmail(para: string, aviso: Aviso, fetcher: typeof fetch): Promise<Resultado> {
  const url = process.env.PASTAVISA_URL!.trim().replace(/\/$/, "");
  const res = await postar(`${url}/api/integracao/aviso`, { Authorization: `Bearer ${process.env.PASTAVISA_INTEGRACAO_CHAVE!.trim()}` }, { para, ...aviso }, fetcher);
  return { status: res.status };
}

async function porWhatsApp(a: { destino: string; nome: string }, aviso: Aviso, chave: string, fetcher: typeof fetch): Promise<Resultado> {
  const base = process.env.HERMES_API_URL!.trim().replace(/\/+$/, "").replace(/\/v1$/, "");
  const texto = [`*${aviso.cliente}* enviou o formulário *${aviso.formulario}*.`, aviso.detalhe, `${PAINEL}${aviso.caminho}`].filter(Boolean).join("\n");
  const mandar = (assumir: boolean) =>
    postar(
      `${base}/v1/conversations`,
      { Authorization: `Bearer ${process.env.HERMES_API_TOKEN!.trim()}`, "Idempotency-Key": `fichavisa:${chave}${assumir ? ":override" : ""}` },
      {
        channel_id: process.env.HERMES_CANAL_NOTIFICACOES!.trim(),
        to: { phone: a.destino, name: a.nome },
        message: { type: "text", text: texto, ...(assumir ? { override_controller: true } : {}) },
        close_after_send: true,
      },
      fetcher
    );
  const res = await mandar(false);
  // 409: um atendente está com a conversa da pessoa. O aviso entra assim mesmo, como no ERP.
  return { status: res.status === 409 ? (await mandar(true)).status : res.status };
}

async function porPush(a: { destino: string; chaves: unknown }, aviso: Aviso, fetcher: typeof fetch): Promise<Resultado> {
  const vapid = chavesVapid()!;
  const pedido = generateRequestDetails(
    { endpoint: a.destino, keys: a.chaves as { p256dh: string; auth: string } },
    JSON.stringify({ titulo: `${aviso.cliente} enviou o formulário`, texto: [aviso.formulario, aviso.detalhe].filter(Boolean).join(" · "), caminho: aviso.caminho }),
    { vapidDetails: { subject: PAINEL, ...vapid }, TTL: VENCE_EM / 1000, urgency: "high" }
  );
  const headers = Object.fromEntries(Object.entries(pedido.headers).filter(([k]) => k.toLowerCase() !== "content-length").map(([k, v]) => [k, String(v)]));
  const res = await fetcher(pedido.endpoint, { method: "POST", headers, body: new Uint8Array(pedido.body!), signal: AbortSignal.timeout(20_000) });
  return { status: res.status };
}

const ORDEM_P256 = BigInt("0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551");

/**
 * As chaves que identificam este servidor no push saem do segredo do app por HKDF, como as do CPF:
 * nada a mais para guardar. Trocar o segredo cancela as inscrições (cada pessoa ativa de novo).
 */
export function chavesVapid(): { publicKey: string; privateKey: string } | null {
  const segredo = process.env.FORMULARIOS_SEGREDO?.trim() || process.env.PLANNER_SIGNING_SECRET?.trim();
  if (!segredo) return null;
  const semente = Buffer.from(crypto.hkdfSync("sha256", segredo, "", "fichavisa:avisos:vapid:v1", 48)).toString("hex");
  const privada = Buffer.from(((BigInt(`0x${semente}`) % (ORDEM_P256 - BigInt(1))) + BigInt(1)).toString(16).padStart(64, "0"), "hex");
  const ecdh = crypto.createECDH("prime256v1");
  ecdh.setPrivateKey(privada);
  return { publicKey: ecdh.getPublicKey().toString("base64url"), privateKey: privada.toString("base64url") };
}

/** Só os serviços de push dos navegadores: o servidor não manda nada para outro endereço. */
const SERVICO_DE_PUSH = /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\//;

/** Confere e arruma o cadastro de quem recebe. Devolve a mensagem de erro se não servir. */
export function lerAvisado(corpo: unknown): { canal: Canal; destino: string; nome: string; quais: string; chaves?: { p256dh: string; auth: string } } | string {
  const c = (corpo && typeof corpo === "object" ? corpo : {}) as Record<string, unknown>;
  const texto = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const nome = texto(c.nome, 80);
  const quais = QUAIS.find((q) => q === c.quais) ?? "todos";
  if (!nome) return "Escreva o nome de quem recebe.";
  if (c.canal === "push") {
    const destino = texto(c.destino, 1000);
    const k = (c.chaves ?? {}) as Record<string, unknown>;
    const chaves = { p256dh: texto(k.p256dh, 200), auth: texto(k.auth, 100) };
    if (!SERVICO_DE_PUSH.test(destino) || !chaves.p256dh || !chaves.auth) return "Este navegador não deu um endereço de aviso que funcione.";
    return { canal: "push", destino, nome, quais, chaves };
  }
  if (c.canal === "email") {
    const destino = texto(c.destino, 254).toLowerCase();
    return /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(destino) ? { canal: "email", destino, nome, quais } : "E-mail inválido.";
  }
  if (c.canal === "whatsapp") {
    const d = texto(c.destino, 30).replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
    return /^[1-9]\d9\d{8}$/.test(d) ? { canal: "whatsapp", destino: `+55${d}`, nome, quais } : "Celular inválido. Escreva com DDD.";
  }
  return "Escolha por onde avisar.";
}
