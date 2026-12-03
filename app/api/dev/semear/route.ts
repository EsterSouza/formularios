import { NextResponse } from "next/server";
import { definicaoSchema } from "@/lib/definicao";
import { prisma } from "@/lib/prisma";
import { hashToken, novoToken } from "@/lib/token";
import satisfacao from "@/modelos/satisfacao-pasta.json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Só no computador: cria as consultoras, o formulário de exemplo e um convite novo. */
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
  const definicao = definicaoSchema.parse(satisfacao);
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
  return NextResponse.json({ link: `${new URL(req.url).origin}/f/${token}` });
}
