/**
 * Perguntas da pasta personalizada de serviço de alimentação (PV-045, 05/12/2026).
 *
 * Quando a cliente marca "Serviço de alimentação" no Cadastro, as etapas "Aparelhos" e "Serviços"
 * dão lugar a "Seu serviço" e "Boas práticas", e a etapa "Quem atende" vira a equipe do negócio,
 * como na ILPI. As respostas ficam em `resposta.alim`.
 *
 * Base: o formulário da Ana Roberta "FORMULÁRIO – PERSONALIZAÇÃO DE PASTA SANITÁRIA" (versão de
 * 25/03/2026, 17 seções, RDC 216/2004). Todas as perguntas dele estão aqui; a pergunta que dependia
 * de um "Sim" só aparece depois dele (decisão do PV-045). O nome e o CNPJ da dedetizadora e da
 * limpeza da caixa d'água ficam nos terceirizados da etapa Estrutura; dias e horário, no Cadastro;
 * observações, no Envio.
 *
 * O que foi acrescentado: o tipo de serviço abre um bloco com as particularidades daquele tipo
 * (distribuição, lanchonete, marmitaria, padaria, bufê, cafeteria, bar, food truck, dark kitchen,
 * cozinha institucional) e a produção dentro de casa. Os preparos de risco (fritura, hambúrguer,
 * peixe cru, maionese caseira, congelados, rotulados) abrem as perguntas dos controles da pasta da
 * Ana: planilhas de óleo, temperatura, descongelamento, amostras, transporte e eventos.
 */
import { arquivosDasPerguntas, faltasDasPerguntas, secoesDasPerguntas, type ArquivoIlpi, type PerguntasDaAtividade } from "./ilpi";

export const ATIVIDADE_ALIMENTACAO = "Serviço de alimentação";

export const ROTULOS_ALIMENTACAO = {
  ap: {
    n: "Seu serviço",
    t: "Seu serviço de alimentação",
    d: "Conte o que você produz e como vende. Essas respostas montam o Manual de Boas Práticas, os POPs e as planilhas da sua pasta. Sem tempo de escrever? Em cada assunto você pode mandar foto ou arquivo.",
  },
  sv: {
    n: "Boas práticas",
    t: "Rotina de boas práticas",
    d: "Conte como a cozinha funciona por dentro: estrutura, água, pragas, equipe, limpeza, lixo e manutenção.",
  },
};

/** Texto da etapa "Quem atende" no serviço de alimentação. */
export const EQUIPE_ALIMENTACAO = {
  t: "Equipe do negócio",
  d: "Cadastre todas as pessoas que trabalham no negócio, com a função de cada uma. Elas entram no Manual de Boas Práticas e nas planilhas de saúde e de treinamento.",
  grupos: [
    { nivel: "Produção", quem: "Cozinheiros, auxiliares de cozinha, confeiteiros, padeiros, pizzaiolos, chapeiros." },
    { nivel: "Atendimento e entrega", quem: "Atendentes, garçons, caixas, entregadores próprios." },
    { nivel: "Apoio", quem: "Limpeza, lavagem de louça, estoque, nutricionista, gestão." },
  ],
  ajuda: "Inclua você, se trabalha na produção, e sócios ou familiares que ajudam.",
  lista: {
    chave: "alimEquipe",
    rotulo: "Prefere mandar a lista da equipe?",
    dica: "Planilha de funcionários, escala ou foto da lista, com nome e função. Com o arquivo, você não precisa cadastrar uma por uma.",
  },
};

/** Tipos de serviço: os mesmos do diagnóstico da vistoria de alimentação (PV-050). */
const RESTAURANTE = "Restaurante (à la carte, self-service ou por quilo)";
const LANCHONETE = "Lanchonete, hamburgueria ou pizzaria";
const MARMITARIA = "Marmitaria ou comida congelada";
const DELIVERY_CASA = "Delivery com cozinha dentro de casa";
const DARK_KITCHEN = "Delivery com cozinha comercial (dark kitchen)";
const PADARIA = "Padaria, confeitaria ou doceria";
const BUFE = "Bufê, eventos ou casa de festas";
const CAFETERIA = "Cafeteria, açaiteria ou sorveteria";
const BAR = "Bar ou petiscaria";
const FOOD_TRUCK = "Food truck, quiosque ou ambulante";
const INSTITUCIONAL = "Cozinha industrial ou institucional";
const ESCOLA = "Cantina escolar ou creche";

export const TIPOS_ALIMENTACAO = [RESTAURANTE, LANCHONETE, MARMITARIA, DELIVERY_CASA, DARK_KITCHEN, PADARIA, BUFE, CAFETERIA, BAR, FOOD_TRUCK, INSTITUCIONAL, ESCOLA, "Outro"];

const tipo = (...igual: string[]) => ({ campo: "tipos", igual });
const preparo = (p: string) => ({ campo: "preparos", igual: [p] });
const SIM = ["Sim", "Não"];
const se = (campo: string, ...igual: string[]) => ({ campo, igual });

const FRITURA = "Frituras";
const HAMBURGUER = "Hambúrguer ou carne moída no local";
const PEIXE_CRU = "Peixe cru (sushi, sashimi, ceviche)";
const MAIONESE = "Maionese, molhos ou cremes caseiros com ovo";
const CONGELADOS = "Comida congelada para vender";
const ROTULADOS = "Produtos embalados com rótulo";

/**
 * Respostas padronizadas (05/12/2026, pedido da Ester): onde a resposta tem poucos jeitos possíveis,
 * a cliente marca em vez de escrever. Fica mais rápido para ela e a resposta entra igual nos POPs e
 * nas planilhas. Texto livre só onde a resposta é única: nomes, cardápio, marcas, endereço.
 */
const TEMPO = ["Até 30 minutos", "De 30 minutos a 1 hora", "De 1 a 2 horas", "De 2 a 4 horas", "Mais de 4 horas"];
const FREQ_LIMPEZA = ["Após cada uso", "Todo dia", "Uma vez por semana", "A cada 15 dias", "Uma vez por mês"];

/** Foto ou arquivo do assunto. Onde ainda há o que escrever, o anexo dispensa a escrita. */
const complemento = (chave: string, exemplos: string, dispensaEscrita = true): ArquivoIlpi => ({
  chave,
  rotulo: dispensaEscrita ? "Prefere mandar foto ou arquivo?" : "Tem foto ou arquivo para mandar?",
  dica: dispensaEscrita
    ? `Com o arquivo, você não precisa escrever as respostas deste assunto. Ex.: ${exemplos}`
    : `Ajuda a deixar a pasta do jeito do seu negócio. Ex.: ${exemplos}`,
});

export const PERGUNTAS_ALIMENTACAO: PerguntasDaAtividade = {
  ap: [
    {
      titulo: "Seu negócio",
      campos: [
        { id: "tipos", tipo: "multipla", rotulo: "Que tipo de serviço de alimentação você tem?", dica: "Marque todos os que valem. Cada tipo abre perguntas próprias.", opcoes: TIPOS_ALIMENTACAO, outro: true, obrigatorio: true },
        { id: "descricao", tipo: "textoLongo", rotulo: "O que você produz e vende?", exemplo: "Almoço executivo de segunda a sexta e bolos por encomenda aos sábados.", obrigatorio: true },
        { id: "consumo", tipo: "multipla", rotulo: "Como o cliente recebe?", opcoes: ["Consome no local", "Retira e leva para casa", "Recebe por entrega"], obrigatorio: true },
        { id: "emCasa", tipo: "escolha", rotulo: "A cozinha fica dentro de casa ou no mesmo terreno da casa?", opcoes: SIM, obrigatorio: true },
        { id: "volume", tipo: "numero", rotulo: "Quantas refeições ou pedidos por dia, em média?", obrigatorio: true },
        { id: "setores", tipo: "escolha", rotulo: "A produção é dividida em setores?", opcoes: SIM, obrigatorio: true },
        { id: "setoresQuais", tipo: "texto", rotulo: "Quais setores?", exemplo: "Cozinha quente, saladas, confeitaria", mostrarSe: se("setores", "Sim"), obrigatorio: true },
        { id: "telefone", tipo: "texto", rotulo: "Telefone do estabelecimento", obrigatorio: true },
        { id: "inscricoes", tipo: "texto", rotulo: "Inscrição municipal e inscrição estadual", dica: "Se não tiver, deixe em branco." },
        { id: "responsavelLegal", tipo: "texto", rotulo: "Nome completo do responsável legal", dica: "Quem responde pela empresa e assina os documentos.", obrigatorio: true },
        { id: "rt", tipo: "escolha", rotulo: "Tem responsável técnico?", dica: "Nutricionista ou outro profissional com registro em conselho.", opcoes: SIM, obrigatorio: true },
        { id: "rtNome", tipo: "texto", rotulo: "Nome completo, profissão e registro do responsável técnico", exemplo: "Ana Souza, nutricionista, CRN-4 12345", mostrarSe: se("rt", "Sim"), obrigatorio: true },
        {
          id: "manipulacaoResp",
          tipo: "texto",
          rotulo: "Quem é responsável pela manipulação dos alimentos no dia a dia?",
          dica: "O dono ou o funcionário que acompanha a produção e responde pelas boas práticas.",
          obrigatorio: true,
        },
        { id: "manipulacaoCurso", tipo: "escolha", rotulo: "Essa pessoa fez curso de boas práticas na manipulação de alimentos?", opcoes: ["Sim, tem certificado", "Sim, sem certificado", "Ainda não"], obrigatorio: true },
      ],
    },
    {
      titulo: "Cardápio e produção",
      complemento: complemento("alimCardapio", "cardápio, fichas técnicas, foto do quadro de preços."),
      campos: [
        { id: "cardapio", tipo: "textoLongo", rotulo: "Quais são os principais produtos do cardápio?", exemplo: "Feijoada, frango grelhado, saladas, sucos naturais, pudim", obrigatorio: true },
        {
          id: "preparos",
          tipo: "multipla",
          rotulo: "Quais destes preparos você faz?",
          dica: "Cada um entra nos controles da sua pasta.",
          opcoes: [FRITURA, "Carnes, aves ou peixes cozidos ou assados", HAMBURGUER, PEIXE_CRU, MAIONESE, "Recheios e coberturas com creme, leite ou ovos", "Saladas cruas ou frutas cortadas", "Sucos naturais", CONGELADOS, ROTULADOS, "Nenhum desses"],
          obrigatorio: true,
        },
        { id: "oleoTroca", tipo: "escolha", rotulo: "Quando você troca o óleo da fritura?", opcoes: ["Todo dia", "A cada 2 ou 3 dias", "Uma vez por semana", "Quando escurece, faz espuma ou solta fumaça", "Outro"], outro: true, mostrarSe: preparo(FRITURA), obrigatorio: true },
        { id: "oleoTeste", tipo: "escolha", rotulo: "Usa fita ou teste para ver a qualidade do óleo?", opcoes: SIM, mostrarSe: preparo(FRITURA), obrigatorio: true },
        { id: "pontoCarne", tipo: "escolha", rotulo: "Como você sabe que o hambúrguer está bem passado por dentro?", opcoes: ["Medimos com termômetro", "Pelo tempo e pela cor", "O cliente escolhe o ponto"], mostrarSe: preparo(HAMBURGUER), obrigatorio: true },
        { id: "peixeOrigem", tipo: "texto", rotulo: "De quem você compra o peixe servido cru e como ele chega?", exemplo: "Peixaria do mercado municipal, entregue em caixa com gelo", mostrarSe: preparo(PEIXE_CRU), obrigatorio: true },
        { id: "peixeCongela", tipo: "escolha", rotulo: "O peixe servido cru é congelado antes do preparo?", opcoes: ["Sim", "Não", "Não sei"], mostrarSe: preparo(PEIXE_CRU), obrigatorio: true },
        { id: "maionese", tipo: "escolha", rotulo: "Que ovo vai na maionese ou no molho caseiro?", opcoes: ["Ovo pasteurizado", "Ovo cru comum", "Ovo cozido", "Partimos de maionese industrializada"], mostrarSe: preparo(MAIONESE), obrigatorio: true },
        { id: "maioneseUso", tipo: "escolha", rotulo: "Por quanto tempo a maionese ou o molho caseiro é usado?", opcoes: ["Só no dia, depois descartamos", "Até 2 dias, na geladeira", "Mais de 2 dias"], mostrarSe: preparo(MAIONESE), obrigatorio: true },
        { id: "congelados", tipo: "textoLongo", rotulo: "Como você congela e identifica a comida para vender?", dica: "Diga o equipamento, a embalagem e a validade que coloca.", mostrarSe: preparo(CONGELADOS), obrigatorio: true },
        {
          id: "rotulo",
          tipo: "multipla",
          rotulo: "O que vai no rótulo hoje?",
          opcoes: ["Nome do produto", "Ingredientes", "Data de fabricação", "Validade", "Modo de conservar", "Alergênicos", "Peso", "Tabela nutricional", "CNPJ e endereço", "Ainda não tenho rótulo"],
          mostrarSe: preparo(ROTULADOS),
          obrigatorio: true,
        },
        { id: "antecedencia", tipo: "escolha", rotulo: "Você prepara comida com antecedência?", opcoes: ["Não, tudo é feito no dia", "Sim, de um dia para o outro", "Sim, com mais de um dia de antecedência"], obrigatorio: true },
        {
          id: "descongelamento",
          tipo: "multipla",
          rotulo: "Como você descongela os alimentos?",
          opcoes: ["Na geladeira", "Em água corrente", "No micro-ondas", "Em temperatura ambiente", "Não descongelamos"],
          obrigatorio: true,
        },
        {
          id: "resfriamento",
          tipo: "multipla",
          rotulo: "Como a comida quente esfria antes de ir para a geladeira?",
          opcoes: ["Em recipientes rasos", "Em banho de gelo", "No ultracongelador", "Esfria fora da geladeira, em temperatura ambiente", "Vai quente direto para a geladeira", "Não guardamos comida pronta"],
          obrigatorio: true,
        },
        { id: "sobras", tipo: "escolha", rotulo: "O que acontece com as sobras do dia?", opcoes: ["Descartamos", "Reaproveitamos", "Doamos", "Não temos sobras"], obrigatorio: true },
        { id: "alergenicos", tipo: "escolha", rotulo: "Você informa ao cliente os ingredientes que causam alergia?", opcoes: ["Sim, no cardápio ou no rótulo", "Só quando perguntam", "Não"], obrigatorio: true },
      ],
    },
    {
      titulo: "Compras e estoque",
      complemento: complemento("alimEstoque", "fotos da despensa e das geladeiras, planilha de validade.", false),
      campos: [
        {
          id: "fornecedores",
          tipo: "multipla",
          rotulo: "Onde você compra os ingredientes?",
          opcoes: ["Atacadista", "Supermercado", "Açougue ou peixaria", "Feira ou hortifrúti", "Fornecedor que entrega", "Direto do produtor", "Outro"],
          outro: true,
          obrigatorio: true,
        },
        { id: "recebimento", tipo: "escolha", rotulo: "Ao receber as compras, alguém confere validade, temperatura e embalagem?", opcoes: ["Sim, e anota", "Sim, sem anotar", "Não"], obrigatorio: true },
        {
          id: "armazenamento",
          tipo: "multipla",
          rotulo: "Como os alimentos ficam guardados?",
          dica: "Marque o que acontece hoje.",
          opcoes: [
            "Despensa ou estoque só para alimentos",
            "Secos em prateleiras, longe do chão e da parede",
            "Secos em caixas ou potes com tampa",
            "Sacos e caixas sobre estrados, nunca no chão",
            "Crus separados dos prontos na geladeira",
            "Produtos de limpeza longe dos alimentos",
            "Nenhum desses",
          ],
          obrigatorio: true,
        },
        { id: "validade", tipo: "escolha", rotulo: "Existe controle de validade?", opcoes: SIM, obrigatorio: true },
        {
          id: "metodo",
          tipo: "escolha",
          rotulo: "Qual método?",
          opcoes: ["Primeiro que vence, primeiro que sai (PVPS)", "Primeiro que entra, primeiro que sai (PEPS)", "Outro"],
          outro: true,
          mostrarSe: se("validade", "Sim"),
          obrigatorio: true,
        },
        { id: "identificados", tipo: "escolha", rotulo: "Os alimentos abertos ou preparados levam etiqueta com nome e validade?", opcoes: SIM, obrigatorio: true },
      ],
    },
    {
      titulo: "Temperatura",
      campos: [
        {
          id: "equipFrio",
          tipo: "multipla",
          rotulo: "Quais equipamentos de frio e de calor você tem?",
          opcoes: ["Geladeira", "Freezer", "Câmara fria", "Balcão refrigerado ou expositor", "Estufa, réchaud ou balcão térmico", "Ultracongelador"],
          obrigatorio: true,
        },
        { id: "termometro", tipo: "escolha", rotulo: "Tem termômetro para medir a temperatura?", opcoes: SIM, obrigatorio: true },
        { id: "tempFreq", tipo: "escolha", rotulo: "Com que frequência a temperatura é medida?", opcoes: ["Mais de uma vez por dia", "Uma vez por dia", "Uma vez por semana", "Não medimos"], mostrarSe: se("termometro", "Sim"), obrigatorio: true },
        { id: "tempGeladeira", tipo: "escolha", rotulo: "Temperatura que a geladeira costuma marcar", opcoes: ["Até 5 °C", "De 6 a 10 °C", "Acima de 10 °C", "Não sei", "Não temos geladeira"], mostrarSe: se("termometro", "Sim"), obrigatorio: true },
        { id: "tempFreezer", tipo: "escolha", rotulo: "Temperatura que o freezer costuma marcar", opcoes: ["-18 °C ou menos", "Entre -17 °C e -10 °C", "Acima de -10 °C", "Não sei", "Não temos freezer"], mostrarSe: se("termometro", "Sim"), obrigatorio: true },
        { id: "tempDistribuicao", tipo: "escolha", rotulo: "Mede a temperatura dos alimentos na hora de servir?", opcoes: ["Sim", "Não", "Não servimos no local"], obrigatorio: true },
      ],
    },
    {
      titulo: "Amostras",
      ajuda: "Amostra é uma porção de cada preparação servida, guardada para análise se alguém passar mal.",
      campos: [
        { id: "amostras", tipo: "escolha", rotulo: "Guarda amostra das preparações servidas?", opcoes: SIM, obrigatorio: true },
        { id: "amostrasOnde", tipo: "escolha", rotulo: "Onde guarda as amostras?", opcoes: ["No freezer, em saco ou pote identificado", "Na geladeira, em saco ou pote identificado", "Outro"], outro: true, mostrarSe: se("amostras", "Sim"), obrigatorio: true },
        { id: "amostrasTempo", tipo: "escolha", rotulo: "Por quanto tempo guarda as amostras?", opcoes: ["24 horas", "48 horas", "72 horas", "Outro"], outro: true, mostrarSe: se("amostras", "Sim"), obrigatorio: true },
      ],
    },
    {
      titulo: "Transporte e entrega",
      campos: [
        { id: "transporte", tipo: "escolha", rotulo: "Os alimentos são transportados?", dica: "Entrega ao cliente, comida levada para evento ou trazida de outra cozinha.", opcoes: SIM, obrigatorio: true },
        {
          id: "transporteTipo",
          tipo: "multipla",
          rotulo: "Como os alimentos são transportados?",
          opcoes: ["Carro ou moto da empresa", "Entregador próprio", "Aplicativo de entrega", "Motoboy terceirizado", "Veículo refrigerado"],
          mostrarSe: se("transporte", "Sim"),
          obrigatorio: true,
        },
        {
          id: "transporteTemp",
          tipo: "escolha",
          rotulo: "A temperatura é controlada no transporte?",
          opcoes: ["Sim, com bolsa ou caixa térmica e termômetro", "Só com bolsa ou caixa térmica", "Não"],
          mostrarSe: se("transporte", "Sim"),
          obrigatorio: true,
        },
        {
          id: "embalagem",
          tipo: "multipla",
          rotulo: "Que embalagens usa no transporte?",
          opcoes: ["Marmita de alumínio com tampa", "Pote plástico com tampa", "Embalagem de isopor", "Caixa ou saco de papel", "Saco plástico", "Lacre ou etiqueta que fecha o pedido", "Outro"],
          outro: true,
          mostrarSe: se("transporte", "Sim"),
          obrigatorio: true,
        },
        { id: "tempoEntrega", tipo: "escolha", rotulo: "Tempo médio entre o fim do preparo e a entrega", opcoes: TEMPO, mostrarSe: se("transporte", "Sim"), obrigatorio: true },
      ],
    },
    // Particularidades de cada tipo de serviço (05/12/2026, pedido da Ester).
    {
      titulo: "Distribuição",
      mostrarSe: tipo(RESTAURANTE, BUFE, INSTITUCIONAL, ESCOLA),
      campos: [
        {
          id: "servir",
          tipo: "multipla",
          rotulo: "Como a comida é servida?",
          opcoes: ["Self-service", "À la carte", "Prato feito ou executivo", "Rodízio", "Bufê em evento", "Porcionada pela equipe"],
          obrigatorio: true,
        },
        { id: "protetor", tipo: "escolha", rotulo: "O balcão do self-service tem protetor salivar?", opcoes: SIM, mostrarSe: se("servir", "Self-service"), obrigatorio: true },
        { id: "exposicao", tipo: "escolha", rotulo: "Quanto tempo a comida fica exposta para servir?", opcoes: TEMPO, obrigatorio: true },
      ],
    },
    {
      titulo: "Lanchonete, hamburgueria ou pizzaria",
      mostrarSe: tipo(LANCHONETE),
      campos: [
        { id: "montagem", tipo: "escolha", rotulo: "Onde ficam os recheios e molhos durante a montagem?", opcoes: ["No balcão refrigerado", "Fora da geladeira até 30 minutos", "Fora da geladeira de 30 minutos a 2 horas", "Fora da geladeira mais de 2 horas"], obrigatorio: true },
        { id: "lenha", tipo: "escolha", rotulo: "Usa forno a lenha?", opcoes: SIM, obrigatorio: true },
        { id: "lenhaOnde", tipo: "texto", rotulo: "Onde a lenha fica guardada?", mostrarSe: se("lenha", "Sim"), obrigatorio: true },
      ],
    },
    {
      titulo: "Marmitaria e comida congelada",
      mostrarSe: tipo(MARMITARIA),
      campos: [
        { id: "porcionamento", tipo: "escolha", rotulo: "Quando as marmitas são montadas?", opcoes: ["Logo depois do preparo, ainda quentes", "Depois que a comida esfria", "Na hora do pedido"], obrigatorio: true },
        { id: "porcionamentoTempo", tipo: "escolha", rotulo: "Quanto tempo a marmita leva até a geladeira, o freezer ou a entrega?", opcoes: TEMPO, obrigatorio: true },
        { id: "congelaOnde", tipo: "escolha", rotulo: "Onde você congela?", opcoes: ["Freezer comum", "Ultracongelador", "Não congelamos"], obrigatorio: true },
      ],
    },
    {
      titulo: "Cozinha compartilhada",
      mostrarSe: tipo(DARK_KITCHEN),
      campos: [
        { id: "compartilha", tipo: "escolha", rotulo: "A cozinha é dividida com outras marcas ou empresas?", opcoes: SIM, obrigatorio: true },
        { id: "compartilhaQuem", tipo: "texto", rotulo: "Quais marcas usam a cozinha e o que cada uma produz?", mostrarSe: se("compartilha", "Sim"), obrigatorio: true },
        { id: "apps", tipo: "multipla", rotulo: "Por onde chegam os pedidos?", opcoes: ["iFood", "Rappi", "99Food", "WhatsApp ou telefone", "Site próprio", "Outro"], outro: true },
      ],
    },
    {
      titulo: "Padaria, confeitaria ou doceria",
      mostrarSe: tipo(PADARIA),
      campos: [
        {
          id: "producaoPropria",
          tipo: "multipla",
          rotulo: "O que é produzido no local?",
          opcoes: ["Pães", "Bolos", "Doces e sobremesas", "Salgados", "Tortas e recheados", "Massas congeladas", "Nada, só revendemos"],
          obrigatorio: true,
        },
        { id: "vitrine", tipo: "escolha", rotulo: "Doces com creme, chantili ou recheio ficam em vitrine refrigerada?", opcoes: ["Sim", "Não", "Não vendemos esses doces"], obrigatorio: true },
        { id: "granel", tipo: "escolha", rotulo: "Vende produtos a granel ou fatiados na hora?", opcoes: SIM },
        { id: "encomendas", tipo: "escolha", rotulo: "Faz encomendas para festas?", opcoes: SIM },
      ],
    },
    {
      titulo: "Bufê e eventos",
      mostrarSe: tipo(BUFE),
      campos: [
        { id: "eventosPreparo", tipo: "escolha", rotulo: "Onde a comida dos eventos é preparada?", opcoes: ["Na nossa cozinha, e levamos ao local", "Na cozinha do local do evento", "Dos dois jeitos"], obrigatorio: true },
        { id: "eventosTempo", tipo: "escolha", rotulo: "Quanto tempo passa entre o fim do preparo e o serviço no evento?", opcoes: TEMPO, obrigatorio: true },
        { id: "eventosEquip", tipo: "multipla", rotulo: "O que você usa para levar e manter a comida?", opcoes: ["Caixa térmica", "Hot box ou carro térmico", "Réchaud", "Balcão refrigerado", "Gelo"], obrigatorio: true },
        { id: "eventosMes", tipo: "numero", rotulo: "Quantos eventos por mês, em média?" },
      ],
    },
    {
      titulo: "Cafeteria, açaiteria ou sorveteria",
      mostrarSe: tipo(CAFETERIA),
      campos: [
        {
          id: "cafeProdutos",
          tipo: "multipla",
          rotulo: "O que você serve?",
          opcoes: ["Café e bebidas com leite", "Açaí", "Sorvete ou picolé", "Milk-shake", "Sucos e vitaminas", "Salgados e lanches", "Doces e bolos"],
          obrigatorio: true,
        },
        { id: "acaiOrigem", tipo: "texto", rotulo: "De quem você compra a polpa de açaí?", mostrarSe: se("cafeProdutos", "Açaí") },
        { id: "sorveteFeito", tipo: "escolha", rotulo: "O sorvete é feito aqui ou comprado pronto?", opcoes: ["Feito aqui", "Comprado pronto", "Dos dois jeitos"], mostrarSe: se("cafeProdutos", "Sorvete ou picolé"), obrigatorio: true },
        { id: "autoatendimento", tipo: "escolha", rotulo: "O cliente se serve dos complementos, como frutas, caldas e granola?", opcoes: SIM, obrigatorio: true },
      ],
    },
    {
      titulo: "Bar ou petiscaria",
      mostrarSe: tipo(BAR),
      campos: [
        { id: "gelo", tipo: "escolha", rotulo: "De onde vem o gelo?", opcoes: ["Fazemos com água filtrada", "Compramos pronto, com rótulo", "Compramos pronto, sem rótulo"], obrigatorio: true },
        { id: "copos", tipo: "escolha", rotulo: "Como os copos são lavados?", opcoes: ["Na lava-louças", "À mão, em pia só para isso", "À mão, na mesma pia da cozinha"], obrigatorio: true },
        { id: "petiscos", tipo: "texto", rotulo: "Quais petiscos saem da cozinha?", exemplo: "Batata frita, frango a passarinho, caldinho de feijão" },
      ],
    },
    {
      titulo: "Food truck, quiosque ou ambulante",
      mostrarSe: tipo(FOOD_TRUCK),
      campos: [
        { id: "ftAgua", tipo: "escolha", rotulo: "De onde vem a água?", opcoes: ["Galões de água mineral", "Reservatório cheio com água da rede", "Ligação direta na rede do local", "Outro"], outro: true, obrigatorio: true },
        { id: "ftLitros", tipo: "numero", rotulo: "Quantos litros o reservatório comporta?", mostrarSe: se("ftAgua", "Reservatório cheio com água da rede") },
        { id: "ftAguaUsada", tipo: "escolha", rotulo: "Para onde vai a água usada?", opcoes: ["Tanque próprio, esvaziado no esgoto", "Ligação direta no esgoto do local", "Outro"], outro: true, obrigatorio: true },
        { id: "ftApoio", tipo: "escolha", rotulo: "Tem cozinha de apoio fora do veículo ou do quiosque?", opcoes: SIM, obrigatorio: true },
        { id: "ftApoioEnd", tipo: "texto", rotulo: "Endereço da cozinha de apoio", mostrarSe: se("ftApoio", "Sim"), obrigatorio: true },
        { id: "ftLocais", tipo: "texto", rotulo: "Onde e em que dias você trabalha?", exemplo: "Praça do bairro, de quinta a domingo; feiras e eventos" },
      ],
    },
    {
      titulo: "Cozinha institucional, escola ou creche",
      mostrarSe: tipo(INSTITUCIONAL, ESCOLA),
      campos: [
        { id: "publico", tipo: "multipla", rotulo: "Para quem são as refeições?", opcoes: ["Trabalhadores de empresa", "Estudantes", "Crianças de creche", "Pacientes", "Idosos", "Outro"], outro: true, obrigatorio: true },
        { id: "refeicoes", tipo: "multipla", rotulo: "Quais refeições servem?", opcoes: ["Café da manhã", "Colação", "Almoço", "Lanche", "Jantar", "Ceia"], obrigatorio: true },
        { id: "dietas", tipo: "multipla", rotulo: "Prepara dietas especiais?", opcoes: ["Para alérgicos", "Sem glúten", "Sem lactose", "Para diabéticos", "Pastosa ou branda", "Não preparamos"], obrigatorio: true },
        { id: "cardapioQuem", tipo: "escolha", rotulo: "Quem monta o cardápio?", opcoes: ["Nutricionista", "A cozinha", "A empresa ou escola contratante", "Outro"], outro: true, obrigatorio: true },
        { id: "contratante", tipo: "texto", rotulo: "Se a cozinha presta serviço a outra empresa ou escola, para qual?" },
      ],
    },
    {
      titulo: "Produção dentro de casa",
      mostrarSe: se("emCasa", "Sim"),
      campos: [
        { id: "casaSeparacao", tipo: "escolha", rotulo: "A cozinha de produção é separada da cozinha da família?", opcoes: ["Sim, é um cômodo só da produção", "Mesma cozinha, em horários separados", "Mesma cozinha, sem separação"], obrigatorio: true },
        { id: "casaEquipamentos", tipo: "escolha", rotulo: "Geladeira, fogão e utensílios são só da produção?", opcoes: ["Sim, só da produção", "Não, são divididos com a família", "Alguns sim, outros não"], obrigatorio: true },
        { id: "casaAcesso", tipo: "escolha", rotulo: "Moradores, crianças ou animais entram na área de produção durante o trabalho?", opcoes: SIM, obrigatorio: true },
        { id: "casaGuarda", tipo: "escolha", rotulo: "Onde ficam os ingredientes, as embalagens e os produtos de limpeza do negócio?", opcoes: ["Em armário ou área só do negócio", "Junto com as coisas da casa"], obrigatorio: true },
      ],
    },
  ],
  sv: [
    {
      titulo: "Estrutura da cozinha",
      complemento: complemento("alimEstrutura", "fotos da cozinha, planta ou projeto.", false),
      campos: [
        { id: "piso", tipo: "escolha", rotulo: "Piso da área de produção", opcoes: ["Cerâmica ou porcelanato", "Granilite", "Epóxi ou resina", "Cimento queimado", "Outro"], outro: true, obrigatorio: true },
        { id: "parede", tipo: "escolha", rotulo: "Paredes da área de produção", opcoes: ["Azulejo até o teto", "Azulejo até a metade e tinta no resto", "Tinta lavável", "Epóxi", "Outro"], outro: true, obrigatorio: true },
        { id: "teto", tipo: "escolha", rotulo: "Teto da área de produção", opcoes: ["Laje pintada", "Forro de PVC", "Forro de gesso", "Telha aparente", "Outro"], outro: true, obrigatorio: true },
        { id: "telas", tipo: "escolha", rotulo: "As janelas da área de produção têm tela contra insetos?", opcoes: ["Sim, todas", "Só algumas", "Não", "Não há janela"], obrigatorio: true },
        { id: "ralos", tipo: "escolha", rotulo: "Os ralos são sifonados, com tampa que abre e fecha?", opcoes: ["Sim, todos", "Só alguns", "Não", "Não há ralo"], obrigatorio: true },
        {
          id: "piaMaos",
          tipo: "escolha",
          rotulo: "Tem pia só para lavar as mãos na área de produção?",
          opcoes: ["Sim, com sabonete, papel toalha e lixeira com pedal", "Sim, mas falta algum desses itens", "Não"],
          obrigatorio: true,
        },
      ],
    },
    {
      titulo: "Água",
      ajuda: "O nome e o CNPJ da empresa que limpa a caixa d'água ficam na etapa Estrutura.",
      campos: [
        { id: "aguaOrigem", tipo: "escolha", rotulo: "De onde vem a água?", opcoes: ["Rede pública", "Poço", "Outro"], outro: true, obrigatorio: true },
        { id: "caixa", tipo: "escolha", rotulo: "Tem caixa d'água?", opcoes: SIM, obrigatorio: true },
        { id: "caixaFreq", tipo: "escolha", rotulo: "De quanto em quanto tempo a caixa d'água é limpa?", opcoes: ["A cada 6 meses", "Uma vez por ano", "Não sei", "Nunca foi limpa"], mostrarSe: se("caixa", "Sim"), obrigatorio: true },
        { id: "cloro", tipo: "escolha", rotulo: "Vocês medem o cloro da água?", opcoes: SIM, obrigatorio: true },
      ],
    },
    {
      titulo: "Controle de pragas",
      ajuda: "O nome e o CNPJ da empresa ficam na etapa Estrutura.",
      campos: [
        { id: "dedetizadora", tipo: "escolha", rotulo: "Tem contrato com empresa de controle de pragas?", opcoes: SIM, obrigatorio: true },
        { id: "pragasFreq", tipo: "escolha", rotulo: "De quanto em quanto tempo a empresa vem?", opcoes: ["Todo mês", "A cada 3 meses", "A cada 6 meses", "Só quando aparece praga"], mostrarSe: se("dedetizadora", "Sim"), obrigatorio: true },
        { id: "pragasData", tipo: "texto", rotulo: "Data da última aplicação", exemplo: "15/10/2026", mostrarSe: se("dedetizadora", "Sim") },
        { id: "pragasRegistro", tipo: "escolha", rotulo: "Vocês anotam quando aparece alguma praga?", opcoes: SIM, obrigatorio: true },
      ],
    },
    {
      titulo: "Manipuladores",
      campos: [
        { id: "manipuladores", tipo: "numero", rotulo: "Quantas pessoas manipulam alimentos?", obrigatorio: true },
        { id: "uniforme", tipo: "escolha", rotulo: "Usam uniforme completo?", dica: "Touca, roupa clara e sapato fechado.", opcoes: ["Sim", "Não", "Só parte da equipe"], obrigatorio: true },
        {
          id: "uniformeDesc",
          tipo: "multipla",
          rotulo: "O que faz parte do uniforme?",
          opcoes: ["Touca ou rede de cabelo", "Roupa clara (dólmã, jaleco ou camiseta)", "Avental", "Calça comprida", "Sapato fechado", "Bota de borracha"],
          mostrarSe: se("uniforme", "Sim", "Só parte da equipe"),
          obrigatorio: true,
        },
        {
          id: "epi",
          tipo: "multipla",
          rotulo: "Quais equipamentos de proteção (EPI) usam?",
          opcoes: ["Luva térmica", "Luva de malha de aço para corte", "Luva de borracha para lavar e limpar", "Avental impermeável", "Bota de borracha", "Roupa para câmara fria", "Não usamos"],
          obrigatorio: true,
        },
        { id: "aso", tipo: "escolha", rotulo: "Fazem exame de saúde ocupacional (ASO)?", opcoes: SIM, obrigatorio: true },
        { id: "asoFreq", tipo: "escolha", rotulo: "De quanto em quanto tempo fazem o exame?", opcoes: ["Uma vez por ano", "A cada 6 meses", "Só na admissão"], mostrarSe: se("aso", "Sim"), obrigatorio: true },
        { id: "treinamento", tipo: "escolha", rotulo: "A equipe recebe treinamento?", opcoes: SIM, obrigatorio: true },
        { id: "treinamentoFreq", tipo: "escolha", rotulo: "De quanto em quanto tempo?", opcoes: ["A cada 6 meses", "Uma vez por ano", "Só quando entra na equipe", "Sem prazo certo"], mostrarSe: se("treinamento", "Sim"), obrigatorio: true },
        {
          id: "treinamentoTemas",
          tipo: "multipla",
          rotulo: "Sobre o quê?",
          opcoes: ["Higiene pessoal e lavagem das mãos", "Boas práticas na manipulação", "Controle de temperatura", "Limpeza e higienização", "Outro"],
          outro: true,
          mostrarSe: se("treinamento", "Sim"),
          obrigatorio: true,
        },
      ],
    },
    {
      titulo: "Limpeza e higienização",
      complemento: complemento("alimLimpeza", "rótulos ou fichas técnicas dos produtos, planilha de limpeza."),
      campos: [
        {
          id: "produtosLimpeza",
          tipo: "multipla",
          rotulo: "Quais produtos de limpeza vocês usam?",
          opcoes: ["Detergente neutro", "Água sanitária ou hipoclorito", "Álcool 70%", "Desengordurante", "Quaternário de amônio", "Sabonete antisséptico para as mãos", "Outro"],
          outro: true,
          obrigatorio: true,
        },
        { id: "fichaTecnica", tipo: "escolha", rotulo: "Tem a ficha técnica dos produtos de limpeza?", opcoes: SIM, obrigatorio: true },
        { id: "diluicao", tipo: "texto", rotulo: "Como os produtos são diluídos?", dica: "Pode pular se mandar a foto dos rótulos.", exemplo: "1 colher de sopa de água sanitária para 1 litro de água" },
        { id: "freqBancadas", tipo: "escolha", rotulo: "Com que frequência limpam as bancadas?", opcoes: FREQ_LIMPEZA, obrigatorio: true },
        { id: "freqPiso", tipo: "escolha", rotulo: "E o piso?", opcoes: FREQ_LIMPEZA, obrigatorio: true },
        { id: "freqParedes", tipo: "escolha", rotulo: "E as paredes?", opcoes: FREQ_LIMPEZA, obrigatorio: true },
        { id: "freqEquipamentos", tipo: "escolha", rotulo: "E os equipamentos (fogão, geladeira, freezer)?", opcoes: FREQ_LIMPEZA, obrigatorio: true },
        { id: "freqUtensilios", tipo: "escolha", rotulo: "E os utensílios (panelas, tábuas, facas)?", opcoes: FREQ_LIMPEZA, obrigatorio: true },
        { id: "hortifruti", tipo: "escolha", rotulo: "Vocês higienizam frutas, verduras e legumes?", opcoes: ["Sim", "Não", "Não usamos"], obrigatorio: true },
        { id: "hortiProduto", tipo: "escolha", rotulo: "Com qual produto?", opcoes: ["Produto próprio para hortifrúti", "Água sanitária", "Vinagre", "Outro"], outro: true, mostrarSe: se("hortifruti", "Sim"), obrigatorio: true },
        { id: "hortiTempo", tipo: "escolha", rotulo: "Quanto tempo deixam de molho?", opcoes: ["Menos de 10 minutos", "De 10 a 15 minutos", "Mais de 15 minutos", "Não deixamos de molho"], mostrarSe: se("hortifruti", "Sim"), obrigatorio: true },
        { id: "hortiMetodo", tipo: "escolha", rotulo: "Como fazem?", opcoes: ["De molho (imersão)", "Borrifando", "Só lavam em água corrente"], mostrarSe: se("hortifruti", "Sim"), obrigatorio: true },
      ],
    },
    {
      titulo: "Lixo e óleo",
      campos: [
        { id: "lixo", tipo: "escolha", rotulo: "Quem recolhe o lixo?", opcoes: ["Coleta da prefeitura", "Empresa particular", "As duas"], obrigatorio: true },
        {
          id: "lixoGuarda",
          tipo: "multipla",
          rotulo: "Como o lixo fica até a coleta?",
          opcoes: ["Em sacos fechados", "Separamos o reciclável", "Em lixeira grande ou contêiner com tampa", "Em área fora da cozinha", "Nenhum desses"],
          obrigatorio: true,
        },
        { id: "lixoFreq", tipo: "escolha", rotulo: "De quanto em quanto tempo o lixo é coletado?", opcoes: ["Todo dia", "Dia sim, dia não", "Duas vezes por semana", "Uma vez por semana"], obrigatorio: true },
        { id: "lixeiras", tipo: "escolha", rotulo: "As lixeiras têm tampa e pedal?", opcoes: ["Sim, todas", "Só algumas", "Não"], obrigatorio: true },
        {
          id: "oleo",
          tipo: "escolha",
          rotulo: "Para onde vai o óleo de cozinha usado?",
          opcoes: ["Empresa ou ponto de coleta", "Doamos ou vendemos para reciclagem", "Vai para o lixo ou para a pia", "Não usamos óleo para fritar"],
          obrigatorio: true,
        },
      ],
    },
    {
      titulo: "Manutenção",
      campos: [
        { id: "manutencao", tipo: "escolha", rotulo: "Os equipamentos têm manutenção preventiva?", opcoes: ["Sim", "Não, só quando quebra"], obrigatorio: true },
        { id: "manutFreq", tipo: "escolha", rotulo: "De quanto em quanto tempo?", opcoes: ["A cada 3 meses", "A cada 6 meses", "Uma vez por ano"], mostrarSe: se("manutencao", "Sim"), obrigatorio: true },
        { id: "manutQuem", tipo: "escolha", rotulo: "Quem faz a manutenção?", opcoes: ["Empresa contratada", "Técnico autônomo", "Nós mesmos"], mostrarSe: se("manutencao", "Sim"), obrigatorio: true },
        {
          id: "equipPrincipais",
          tipo: "multipla",
          rotulo: "Quais equipamentos de cozinha vocês têm?",
          dica: "Geladeira e freezer você já marcou em Temperatura.",
          opcoes: ["Fogão industrial", "Fogão doméstico", "Forno", "Forno combinado", "Fritadeira", "Chapa", "Micro-ondas", "Liquidificador ou processador", "Batedeira", "Coifa ou exaustor", "Lava-louças", "Balança", "Outro"],
          outro: true,
          obrigatorio: true,
        },
      ],
    },
    {
      titulo: "Documentos que você já tem",
      campos: [
        {
          id: "docsTem",
          tipo: "multipla",
          rotulo: "O que o negócio já tem?",
          opcoes: ["Manual de Boas Práticas", "POPs", "Planilhas de controle", "Licença sanitária (alvará sanitário)", "Certificado ou dispensa dos Bombeiros", "Alvará de funcionamento", "Nenhum desses"],
          obrigatorio: true,
        },
      ],
      complemento: {
        chave: "alimDocs",
        rotulo: "Envie os documentos que já tem",
        dica: "Licença sanitária, certificado dos Bombeiros, alvará, Manual de Boas Práticas, POPs e planilhas que você já usa. Envie em PDF, foto ou Word. Usamos só para montar a sua pasta.",
      },
    },
  ],
};

export const faltasDaAlimentacao = (dados: Record<string, unknown>, temArquivo?: (chave: string) => boolean) => faltasDasPerguntas(PERGUNTAS_ALIMENTACAO, dados, temArquivo);
export const secoesDaAlimentacao = (dados: Record<string, unknown>) => secoesDasPerguntas(PERGUNTAS_ALIMENTACAO, dados);
export const ARQUIVOS_ALIMENTACAO: Record<string, string> = arquivosDasPerguntas(PERGUNTAS_ALIMENTACAO, { alimDocs: "Documentos do serviço de alimentação" });

/** Funções da equipe de um serviço de alimentação (no lugar da lista de profissões de saúde). */
export const PROFISSOES_ALIMENTACAO = [
  "Cozinheira",
  "Auxiliar de cozinha",
  "Chef de cozinha",
  "Confeiteira",
  "Padeira",
  "Pizzaiola",
  "Sushiman",
  "Chapeira",
  "Copeira",
  "Atendente",
  "Garçom",
  "Caixa",
  "Entregador",
  "Auxiliar de limpeza",
  "Estoquista",
  "Nutricionista",
  "Técnica em nutrição",
  "Gestora ou proprietária",
  "Outra",
];

/** Ambientes de um serviço de alimentação (no lugar dos ambientes de saúde). */
export const AMBIENTES_ALIMENTACAO = [
  "Recebimento de mercadorias",
  "Estoque seco ou despensa",
  "Câmara fria ou área de refrigeração",
  "Pré-preparo",
  "Cozinha ou área de preparo",
  "Confeitaria ou padaria",
  "Lavagem de utensílios",
  "Distribuição ou balcão",
  "Salão de atendimento",
  "Banheiro de clientes",
  "Banheiro ou vestiário de funcionários",
  "DML",
  "Área de lixo",
  "Área externa",
];

/** Terceirizados que só o serviço de alimentação vê, além dos da lista geral. */
export const TERCEIRIZADOS_ALIMENTACAO = ["Coleta de óleo usado", "Limpeza da caixa de gordura", "Análise da água"];
