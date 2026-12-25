import { NextResponse } from "next/server";
import { definicaoSchema } from "@/lib/definicao";
import { comOndeViu } from "@/lib/ondeViu";
import { prisma } from "@/lib/prisma";
import { hashToken, novoToken } from "@/lib/token";
import { criarLink } from "@/lib/pasta/acesso";
import satisfacao from "@/modelos/satisfacao-pasta.json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Só no computador: cria as consultoras, o formulário de exemplo e um convite novo, e um link de
 * teste da Pasta Personalizada (sem CPF; o painel cria com CPF).
 */
export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "Não existe." }, { status: 404 });
  const ester = await prisma.consultora.upsert({
    where: { slug: "ester" },
    update: {},
    create: { slug: "ester", nome: "Ester Caiafa", titulo: "Consultora sanitária", area: "saude" },
  });
  await prisma.consultora.upsert({
    where: { slug: "ana-roberta" },
    update: {},
    create: { slug: "ana-roberta", nome: "Ana Roberta", titulo: "Consultora sanitária", area: "alimentos" },
  });
  const definicao = comOndeViu(definicaoSchema.parse(satisfacao));
  const formulario = await prisma.formulario.upsert({
    where: { slug: "satisfacao-pasta" },
    update: {},
    create: { slug: "satisfacao-pasta", nome: "Pesquisa de satisfação da Pasta Personalizada", tipo: "pesquisa", consultoraId: ester.id },
  });
  const ultima = await prisma.formularioVersao.findFirst({ where: { formularioId: formulario.id }, orderBy: { numero: "desc" } });
  if (!ultima || JSON.stringify(ultima.definicao) !== JSON.stringify(definicao)) {
    await prisma.formularioVersao.create({ data: { formularioId: formulario.id, numero: (ultima?.numero ?? 0) + 1, definicao } });
  }
  const token = novoToken();
  await prisma.convite.create({
    data: { tokenHash: hashToken(token), formularioId: formulario.id, origem: "manual", nome: "Cliente de teste", preenchido: { nome: "Cliente de teste" } },
  });
  const pasta = await criarLink({ nome: "Cliente de teste", versao: "Impressa colorida + digital", origem: "manual" });
  const origem = new URL(req.url).origin;
  return NextResponse.json({ link: `${origem}/f/${token}`, linkPasta: `${origem}/pasta/${pasta.token}` });
}
