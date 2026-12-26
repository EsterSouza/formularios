import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { avisarPortalDepois } from "@/lib/aviso-portal";
import { refDaResposta, storageFileExists } from "@/lib/armazenamento";
import { DESTINO_COPIA_TERMO, DESTINO_PASTAVISA, entregarDepois } from "@/lib/fila";
import { caminhoNoPainel, DESTINO_N8N, envioParaN8n } from "@/lib/n8n";
import { criarAvisos } from "@/lib/avisos";
import { ENVIADA, limitar, logFormulario, naoEncontrado, PARCIAL, reler, respostaPorToken, SEM_CACHE } from "@/lib/pasta/acesso";
import { lerArquivos, TAMANHO_MAXIMO_DIRETO_NA_ROTA, type ArquivosFormulario } from "@/lib/pasta/arquivos";
import { formularioDaPasta, payloadDaPasta } from "@/lib/pasta/evento";
import { AGUARDANDO_VENDA, cnpjJaUsado, hashCpfJaUsado, ligarVenda, ORIGEM_FIXO, semVenda } from "@/lib/pasta/fixo";
import { bloqueios, calcularPendencias, paraCliente } from "@/lib/pasta/pendencias";
import { versaoDosTermos } from "@/lib/pasta/termos";
import { dadosDaCompra, emailDaCliente, emProducao, formularioEnviado, formularioTravado, jaEnviado, lerResposta, visaoPublica } from "@/lib/pasta/visao";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: { token: string } };

/** Campos de arquivo que travam o envio. */
const CHAVES_OBRIGATORIAS = ["espaco", "salas", "banheiro", "dml", "abrigo", "projeto", "logo", "rubrica"];

/**
 * Envia a resposta salva. O servidor refaz as pendências e recusa o envio sem fotos (ou projeto),
 * logo, aceite e rubrica, não importa o que a tela diga. Grava o aceite (data e nome de quem
 * assinou) e põe o envio na fila para o PastaVISA (`Evento`, destino `pastavisa`) e para o fluxo de
 * formulários do n8n, que registra no ERP (`lib/n8n.ts`; não espera a venda).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const limite = limitar(req, "enviar");
  if (limite) return limite;
  let respostaId: string | undefined;
  try {
    const resposta = await respostaPorToken(params.token);
    if (!resposta) return naoEncontrado();
    respostaId = resposta.id;
    if (formularioTravado(resposta)) return emProducao();
    // Reenviar sem corrigir regravaria a data do aceite só com o link.
    if (formularioEnviado(resposta)) return jaEnviado();

    const dados = lerResposta(resposta.dados);
    const anotados = lerArquivos(resposta.arquivos);
    const [arquivos, perdidos] = await Promise.all([arquivosQueChegaram(resposta.id, anotados), arquivosQueNaoChegaram(resposta.id, anotados)]);
    const pendencias = calcularPendencias(dados, arquivos, dadosDaCompra(resposta));
    const travas = bloqueios(pendencias);
    if (travas.length || perdidos.length) {
      const textos = [...travas.map((p) => p.texto), ...perdidos.map((nome) => `O arquivo "${nome}" não terminou de subir. Apague e envie de novo.`)];
      return NextResponse.json(
        { error: "Ainda falta o que é obrigatório para enviar.", bloqueios: textos },
        { status: 422, headers: SEM_CACHE }
      );
    }

    // Link fixo: um formulário por CPF ou CNPJ, conferido de novo no envio (o CNPJ pode ter mudado
    // no meio, e dois pedidos ao mesmo tempo passam juntos pela entrada).
    if (resposta.convite.origem === ORIGEM_FIXO) {
      const repetido = (await cnpjJaUsado((dados.cad as { cnpj?: unknown } | undefined)?.cnpj, resposta.id, resposta.formularioId))
        ? "CNPJ"
        : resposta.convite.cpfHash && (await hashCpfJaUsado(resposta.convite.cpfHash, resposta.convite.id, resposta.formularioId))
          ? "CPF"
          : null;
      if (repetido) {
        return NextResponse.json(
          { error: `Já existe um formulário com este ${repetido}. Fale com a gente no WhatsApp (21) 99339-7315.` },
          { status: 409, headers: SEM_CACHE }
        );
      }
      // Ainda sem venda: tenta achar pelo e-mail antes de decidir se a produção espera.
      if (semVenda(resposta) && (await ligarVenda(resposta.convite.id, resposta.convite.email))) {
        resposta.convite = (await reler(resposta.id))?.convite ?? resposta.convite;
      }
    }
    // Sem venda ligada, o envio fica parado até a Ester confirmar o pagamento no painel.
    const aguardaVenda = semVenda(resposta);

    const agora = new Date();
    const gravou = await prisma.$transaction(async (tx) => {
      // Grava só se nada mudou desde a conferência acima (dados e arquivos são os mesmos que
      // passaram pelas pendências), se ainda é rascunho e se a produção não começou.
      const { count } = await tx.resposta.updateMany({
        where: {
          id: resposta.id,
          estado: PARCIAL,
          travadaEm: null,
          versaoDados: resposta.versaoDados,
          versaoArquivos: resposta.versaoArquivos,
        },
        data: {
          estado: ENVIADA,
          enviadaEm: agora,
          pendencias: JSON.parse(JSON.stringify(pendencias)),
          aceiteEm: agora,
          // Quem aceita é quem comprou, e a assinatura é a prova.
          aceiteNome: String(dados.rubNome || resposta.convite.nome || "").trim().slice(0, 200) || null,
        },
      });
      if (!count) return false;
      const enviada = await tx.resposta.findUnique({ where: { id: resposta.id } });
      if (!enviada) return false;
      // Um envio novo substitui o que ainda não foi entregue: o PastaVISA nunca recebe o velho
      // depois do novo.
      await tx.evento.updateMany({
        where: { respostaId: resposta.id, destino: { in: [DESTINO_PASTAVISA, DESTINO_N8N] }, situacao: { in: ["pendente", AGUARDANDO_VENDA] } },
        data: { situacao: "substituido" },
      });
      await tx.evento.create({
        data: {
          tipo: "resposta.enviada",
          respostaId: resposta.id,
          destino: DESTINO_PASTAVISA,
          ...(aguardaVenda ? { situacao: AGUARDANDO_VENDA } : {}),
          payload: JSON.parse(JSON.stringify(payloadDaPasta({ ...enviada, convite: resposta.convite }, pendencias, agora))),
        },
      });
      await tx.evento.create({
        data: {
          tipo: "resposta.enviada",
          respostaId: resposta.id,
          destino: DESTINO_N8N,
          payload: JSON.parse(
            JSON.stringify(
              envioParaN8n({
                respostaId: resposta.id,
                slug: formularioDaPasta(dados),
                pasta: true,
                dados,
                convite: resposta.convite,
                origem: enviada.origem,
                enviadaEm: agora,
              })
            )
          ),
        },
      });
      // Cópia do termo aceito, uma vez: corrigir e reenviar não é aceitar de novo. A versão 1 não
      // prometia cópia.
      const versao = versaoDosTermos(dados);
      if (versao >= 2 && !(await tx.evento.findFirst({ where: { respostaId: resposta.id, destino: DESTINO_COPIA_TERMO }, select: { id: true } }))) {
        await tx.evento.create({
          data: {
            tipo: "termo.aceito",
            respostaId: resposta.id,
            destino: DESTINO_COPIA_TERMO,
            payload: { para: emailDaCliente(resposta), nome: enviada.aceiteNome, versao, aceiteEm: agora.toISOString() },
          },
        });
      }
      return true;
    });
    if (!gravou) {
      return NextResponse.json({ error: "Suas respostas mudaram enquanto enviava. Clique em Enviar de novo." }, { status: 409, headers: SEM_CACHE });
    }
    await criarAvisos({
      respostaId: resposta.id,
      slug: formularioDaPasta(dados),
      cliente: resposta.convite.nome,
      detalhe: [resposta.convite.produto, aguardaVenda ? "Falta confirmar o pagamento no painel" : null].filter(Boolean).join(" · "),
      caminho: caminhoNoPainel({ pasta: true, respostaId: resposta.id }),
    });
    avisarPortalDepois([resposta.id]);
    // Tenta entregar já; se o PastaVISA não responder, o evento fica na fila.
    entregarDepois((erro) => logFormulario("fila", 500, erro, respostaId));
    const enviado = await reler(resposta.id);
    if (!enviado) return naoEncontrado();
    return NextResponse.json({ ...visaoPublica(enviado), pendencias: paraCliente(pendencias) }, { headers: SEM_CACHE });
  } catch (erro) {
    logFormulario("enviar", 500, erro, respostaId);
    return NextResponse.json({ error: "Não conseguimos enviar agora. Suas respostas continuam salvas." }, { status: 500 });
  }
}

/**
 * Nos campos obrigatórios, só conta arquivo que está mesmo no Storage e dentro da área desta
 * resposta. O upload direto é anotado na assinatura, antes de o navegador mandar o arquivo; aqui
 * se confirma que ele chegou.
 */
async function arquivosQueChegaram(id: string, arquivos: ArquivosFormulario): Promise<ArquivosFormulario> {
  const conferidos: ArquivosFormulario = { ...arquivos };
  await Promise.all(
    CHAVES_OBRIGATORIAS.map(async (chave) => {
      for (const arquivo of arquivos[chave] ?? []) {
        if (refDaResposta(arquivo.ref, id) && (await storageFileExists(arquivo.ref))) {
          conferidos[chave] = [arquivo];
          return;
        }
      }
      delete conferidos[chave];
    })
  );
  return conferidos;
}

/**
 * Nome dos arquivos anotados que não estão no Storage, em qualquer campo. Só os grandes podem
 * faltar: os menores são gravados pelo servidor antes de entrarem na lista. A assinatura fica de
 * fora porque não se apaga (e é conferida acima).
 */
async function arquivosQueNaoChegaram(id: string, arquivos: ArquivosFormulario): Promise<string[]> {
  const grandes = Object.entries(arquivos)
    .filter(([chave]) => chave !== "rubrica")
    .flatMap(([, lista]) => lista)
    .filter((a) => a.tamanho > TAMANHO_MAXIMO_DIRETO_NA_ROTA);
  const chegou = await Promise.all(grandes.map(async (a) => refDaResposta(a.ref, id) && (await storageFileExists(a.ref))));
  return grandes.filter((_, i) => !chegou[i]).map((a) => a.nome);
}
