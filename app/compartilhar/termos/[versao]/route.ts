import { NextRequest } from "next/server";
import { termosDaVersao } from "@/lib/pasta/termos";

type Params = { params: { versao: string } };

/**
 * Texto público de cada versão do termo de contratação da Pasta Personalizada. O PastaVISA lê daqui
 * o trecho entre os comentários para montar a cópia por e-mail; o link também serve à cliente.
 */
export async function GET(_req: NextRequest, { params }: Params) {
  const texto = /^\d{1,3}$/.test(params.versao) ? termosDaVersao(Number(params.versao)) : null;
  if (!texto) return new Response("Termo não encontrado.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const html = `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Termo da Pasta Sanitária Personalizada, versão ${params.versao}</title>
<style>body{margin:0 auto;max-width:760px;padding:32px 20px;font:16px/1.6 Arial,sans-serif;color:#16203C}h1{font-size:24px;line-height:1.3}h4{font-size:16px;margin:28px 0 8px}</style></head>
<body><h1>Termos de contratação, personalização, cancelamento e reembolso</h1>
<!--termo-->${texto}<!--/termo-->
</body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
