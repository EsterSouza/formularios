import { createHash, randomBytes } from "node:crypto";

/** Token do link: 32 bytes aleatórios. O banco guarda só o sha256. */
export const novoToken = () => randomBytes(32).toString("base64url");
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const tokenComFormato = (t: string) => /^[A-Za-z0-9_-]{30,80}$/.test(t);
