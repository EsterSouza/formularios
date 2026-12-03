import { createHash, randomBytes } from "node:crypto";

/** Token do link: 32 bytes aleatórios. O banco guarda só o sha256. */
export const novoToken = () => randomBytes(32).toString("base64url");
/**
 * Código do link da pasta (03/12/2026, pedido da Ester: o link longo parecia estranho para a
 * cliente). 15 letras e números sem os que se confundem (0/o, 1/l/i), em três grupos:
 * "k7q2x-m9pw3-ah8cd". 31^15 ≈ 2^74 combinações; com o limite por IP e o prazo de 90 dias,
 * adivinhar não é viável.
 */
export const ALFABETO_CODIGO = "23456789abcdefghjkmnpqrstuvwxyz";
export const FORMATO_CODIGO = /^[2-9a-hjkmnp-z]{5}-[2-9a-hjkmnp-z]{5}-[2-9a-hjkmnp-z]{5}$/;
export function novoCodigo(): string {
  const letras: string[] = [];
  while (letras.length < 15) {
    for (const b of randomBytes(32)) {
      // 248 = 31 * 8: descarta o resto para não pender para nenhuma letra.
      if (b < 248 && letras.length < 15) letras.push(ALFABETO_CODIGO[b % 31]);
    }
  }
  return [letras.slice(0, 5), letras.slice(5, 10), letras.slice(10)].map((g) => g.join("")).join("-");
}

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const tokenComFormato = (t: string) => /^[A-Za-z0-9_-]{30,80}$/.test(t);
