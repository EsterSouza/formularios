/**
 * CPF de quem comprou a Pasta Personalizada (03/12/2026, pedido da Ester, com
 * cuidado de LGPD).
 *
 * O CPF chega com a compra e nunca é gravado em claro. O banco guarda três coisas:
 * - a máscara "***.***.*89-**", para a cliente conferir sem o número aparecer
 *   na tela (o link pode ser repassado). Auditoria de 03/12: a máscara do governo
 *   ("***.456.789-**") mostra 6 dos 9 dígitos e, com os verificadores, deixa só
 *   mil CPFs possíveis; esta mostra 2 e deixa dez milhões;
 * - um HMAC-SHA256 com chave secreta do servidor, para conferir o CPF que ela
 *   digita ao pedir para corrigir o formulário já enviado. Sem a chave, quem
 *   copiar a tabela não consegue testar os CPFs possíveis;
 * - o número cifrado (AES-256-GCM), porque a Ester precisa dele na etiqueta de
 *   envio no fim do serviço (03/12, decisão dela; base legal: execução do
 *   contrato). Só a rota interna de administradora decifra, e nunca para a cliente.
 *
 * As duas chaves saem do segredo do servidor por HKDF, cada uma com rótulo próprio
 * (os rótulos são os do PastaVISA, para os links criados lá conferirem aqui).
 * Segredo deste app: `FORMULARIOS_SEGREDO`. `PLANNER_SIGNING_SECRET` (o do PastaVISA)
 * vale como alternativa: grava com o primeiro que existir e confere e decifra com
 * qualquer um dos dois. Trocar o segredo invalida a conferência e a leitura do CPF
 * dos links já gerados (a Ester grava o CPF de novo pelo painel).
 */

import crypto from "node:crypto";

const ROTULO = "pastavisa:formulario:cpf:v1";
const ROTULO_CIFRA = "pastavisa:formulario:cpf-cifra:v1";

export const soDigitos = (v: unknown) => (typeof v === "string" ? v.replace(/\D/g, "") : "");

/** Confere os dois dígitos verificadores; recusa sequência repetida (111.111.111-11). */
export function cpfValido(valor: unknown): boolean {
  const d = soDigitos(valor);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const digito = (ate: number) => {
    let soma = 0;
    for (let i = 0; i < ate; i++) soma += Number(d[i]) * (ate + 1 - i);
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };
  return digito(9) === Number(d[9]) && digito(10) === Number(d[10]);
}

/** "***.***.*89-**": só dois dígitos, o bastante para a cliente reconhecer o dela. */
export function mascararCpf(valor: unknown): string {
  const d = soDigitos(valor);
  if (d.length !== 11) throw new Error("CPF incompleto");
  return `***.***.*${d.slice(7, 9)}-**`;
}

/** Segredos aceitos, na ordem: o deste app e o do PastaVISA. */
function segredos(): string[] {
  const lista = [process.env.FORMULARIOS_SEGREDO?.trim(), process.env.PLANNER_SIGNING_SECRET?.trim()].filter((s): s is string => !!s);
  return Array.from(new Set(lista));
}

/** `segredo` explícito só nos testes; sem ele, todos os configurados. */
function candidatos(segredo?: string): string[] {
  const lista = segredo ? [segredo] : segredos();
  if (!lista.length) throw new Error("FORMULARIOS_SEGREDO não configurado.");
  return lista;
}

function chave(segredo: string, rotulo = ROTULO): Buffer {
  return Buffer.from(crypto.hkdfSync("sha256", segredo, Buffer.alloc(0), rotulo, 32));
}

/**
 * "v1.<iv>.<tag>.<cifrado>", em base64url, com a chave do rótulo. IV aleatório a cada vez.
 * Serve ao CPF e ao código do link (lib/pasta/linkGuardado.ts), cada um com rótulo próprio.
 */
export function cifrarTexto(texto: string, rotulo: string, segredo?: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", chave(candidatos(segredo)[0], rotulo), iv);
  c.setAAD(Buffer.from(rotulo));
  const cifrado = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return ["v1", iv, c.getAuthTag(), cifrado].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}

/** O texto, ou null se adulterado, de outra chave, de outro rótulo ou mal formado. */
export function decifrarTexto(guardado: string | null | undefined, rotulo: string, segredo?: string): string | null {
  const partes = guardado?.split(".");
  if (!partes || partes.length !== 4 || partes[0] !== "v1") return null;
  const [iv, tag, cifrado] = partes.slice(1).map((p) => Buffer.from(p, "base64url"));
  if (iv.length !== 12 || tag.length !== 16) return null;
  for (const s of candidatos(segredo)) {
    try {
      const d = crypto.createDecipheriv("aes-256-gcm", chave(s, rotulo), iv, { authTagLength: 16 });
      d.setAAD(Buffer.from(rotulo));
      d.setAuthTag(tag);
      return Buffer.concat([d.update(cifrado), d.final()]).toString("utf8");
    } catch {
      // outra chave, adulterado ou mal formado: tenta o próximo segredo
    }
  }
  return null;
}

export function cifrarCpf(valor: unknown, segredo?: string): string {
  const d = soDigitos(valor);
  if (d.length !== 11) throw new Error("CPF incompleto");
  return cifrarTexto(d, ROTULO_CIFRA, segredo);
}

/** Só dígitos, ou null se adulterado, de outra chave ou mal formado. */
export function decifrarCpf(guardado: string | null | undefined, segredo?: string): string | null {
  const cpf = decifrarTexto(guardado, ROTULO_CIFRA, segredo);
  return cpf && cpfValido(cpf) ? cpf : null;
}

export const formatarCpf = (d: string) => `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;

const hmac = (d: string, segredo: string) => crypto.createHmac("sha256", chave(segredo)).update(d).digest("hex");

/** HMAC com o segredo principal (o primeiro configurado). */
export function hashCpf(valor: unknown, segredo?: string): string {
  const d = soDigitos(valor);
  if (d.length !== 11) throw new Error("CPF incompleto");
  return hmac(d, candidatos(segredo)[0]);
}

/** O HMAC do CPF com cada segredo aceito: acha o convite gravado com qualquer um deles. */
export function hashesCpf(valor: unknown): string[] {
  const d = soDigitos(valor);
  if (d.length !== 11) throw new Error("CPF incompleto");
  return candidatos().map((s) => hmac(d, s));
}

/** Compara em tempo constante, com cada segredo aceito. CPF mal formado nunca confere. */
export function cpfConfere(digitado: unknown, hashGuardado: string | null | undefined, segredo?: string): boolean {
  if (!hashGuardado || !cpfValido(digitado)) return false;
  const b = Buffer.from(hashGuardado, "hex");
  return candidatos(segredo).some((s) => {
    const a = Buffer.from(hmac(soDigitos(digitado), s), "hex");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
}

/** O que o convite grava: máscara, HMAC e o número cifrado. Em claro, só na memória deste pedido. */
export function cpfDaCompra(valor: unknown): { cpfHash: string; cpfMascara: string; cpfCifrado: string } {
  return { cpfHash: hashCpf(valor), cpfMascara: mascararCpf(valor), cpfCifrado: cifrarCpf(valor) };
}
