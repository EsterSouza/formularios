/**
 * Código do link guardado cifrado (04/12/2026, pedido da Ester: copiar no painel o mesmo link
 * que a pessoa recebeu, para ela continuar de onde parou).
 *
 * O banco segue achando o link pelo SHA-256 (`tokenHash`); o código em si vai cifrado em
 * AES-256-GCM com chave própria (HKDF do segredo do servidor, rótulo diferente do CPF). Só a
 * rota interna de administradora decifra. Sem segredo configurado, o link nasce sem cópia
 * guardada e o painel oferece gerar outro.
 */

import { cifrarTexto, decifrarTexto } from "@/lib/pasta/cpf";
import { FORMATO_CODIGO } from "@/lib/token";

const ROTULO = "formularios:link:v1";

export function guardarCodigo(codigo: string, segredo?: string): string | null {
  try {
    return cifrarTexto(codigo, ROTULO, segredo);
  } catch {
    return null;
  }
}

/** O código do link, ou null se não há cópia, se foi adulterado ou se o segredo mudou. */
export function lerCodigo(guardado: string | null | undefined, segredo?: string): string | null {
  if (!guardado) return null;
  try {
    const codigo = decifrarTexto(guardado, ROTULO, segredo);
    return codigo && FORMATO_CODIGO.test(codigo) ? codigo : null;
  } catch {
    return null;
  }
}

/**
 * Caminho do link que a pessoa recebeu (sem o domínio), ou null quando não há como copiar:
 * link antigo sem cópia, revogado ou vencido. Aí o painel oferece gerar outro.
 */
export function caminhoDoLink(
  c: LinkGuardado,
  prefixo: "/pasta/" | "/f/",
  agora = Date.now()
): string | null {
  const codigo = codigoAberto(c, agora);
  return codigo ? `${prefixo}${codigo}` : null;
}

type LinkGuardado = { tokenCifrado: string | null; revogadoEm: Date | null; expiraEm: Date | null };

/** O código do link que ainda abre (não revogado nem vencido), ou null. */
export function codigoAberto(c: LinkGuardado, agora = Date.now()): string | null {
  if (c.revogadoEm || !c.expiraEm || c.expiraEm.getTime() <= agora) return null;
  return lerCodigo(c.tokenCifrado);
}
