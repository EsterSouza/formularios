/**
 * Perguntas da pasta personalizada de ILPI (04/12/2026, pedido da Ester).
 *
 * Quando a cliente marca ILPI no Cadastro, as etapas "Aparelhos" e "Serviços" dão lugar a
 * "Residentes e saúde" e "Rotina e gestão", e a etapa "Quem atende" pede cargo, carga horária e
 * turno de cada pessoa (plano de trabalho, organograma, escalas). As respostas ficam em
 * `resposta.ilpi`.
 *
 * Base: o levantamento operacional do Google Forms (16/04/2026); os editáveis da Rede Sênior BH
 * (08/2026), o conjunto mais completo (POP.ENF 001-020, POP.GERAL 001-008, POP.NUT 001-015,
 * PLA.NUT 001-006, regimento, contrato, distratos, acolhimento temporário, plano de trabalho, PIA,
 * PAISI, contingência, PGRSS, manual da UAN); os campos que o plano de trabalho, o regimento e o
 * contrato pedem; a RDC 502/2021 e, no RJ, a Lei 8.049/2018 (equipe de nível superior, técnicos
 * por grau, escalas de AVD e cognição no prontuário), como o roteiro de ILPI do InspecVISA cobra.
 *
 * Dados de cada residente (PIA, PAISI, lista por grau) não entram aqui: são preenchidos pela casa
 * a cada admissão. Aqui só contagens.
 *
 * A posição das etapas não muda (pendências apontam para o índice), só o nome e o conteúdo.
 */

export const ATIVIDADE_ILPI = "ILPI";

export type CampoIlpi = {
  id: string;
  tipo: "texto" | "textoLongo" | "numero" | "escolha" | "multipla";
  rotulo: string;
  dica?: string;
  exemplo?: string;
  opcoes?: string[];
  /** Abre um campo de texto quando a cliente marca "Outro". */
  outro?: boolean;
  obrigatorio?: boolean;
  /** Só aparece quando o outro campo tem (ou contém) um destes valores. */
  mostrarSe?: { campo: string; igual: string[] };
  /** Continua obrigatória mesmo com o anexo do assunto. */
  sempre?: boolean;
  /** Anexo que substitui a resposta escrita: com ele, a pergunta deixa de ser obrigatória. */
  ouArquivo?: ArquivoIlpi;
  /**
   * As opções são as pessoas cadastradas em "Quem atende", seguidas das `opcoes` fixas
   * (odontologia, 07/12/2026: RT, substituto, supervisor do raio X). Guarda o nome.
   */
  daEquipe?: boolean;
};

export type ArquivoIlpi = {
  chave: string;
  rotulo: string;
  dica: string;
  obrigatorio?: boolean;
  mostrarSe?: CampoIlpi["mostrarSe"];
  /** Tipos aceitos no seletor; sem isso, imagem, PDF e Word. */
  aceita?: string;
};
/**
 * `complemento`: foto ou arquivo que a cliente manda no lugar de escrever (04/12/2026, pedido da
 * Ester: nem toda cliente tem meia hora para o roteiro). Com ele, nada do bloco que se escreve
 * (texto, número) continua obrigatório, salvo o campo marcado `sempre`; as de marcar continuam.
 */
export type BlocoIlpi = {
  titulo: string;
  ajuda?: string;
  campos: CampoIlpi[];
  arquivos?: ArquivoIlpi[];
  complemento?: ArquivoIlpi;
  /** Bloco inteiro só aparece quando o campo tem um destes valores (alimentação: tipo de serviço). */
  mostrarSe?: CampoIlpi["mostrarSe"];
};

export type EtapaIlpi = "ap" | "sv";
/** Perguntas que entram no lugar de aparelhos e serviços (ILPI, alimentação). */
export type PerguntasDaAtividade = Record<EtapaIlpi, BlocoIlpi[]>;

export const ROTULOS_ILPI: Record<EtapaIlpi, { n: string; t: string; d: string }> = {
  ap: {
    n: "Residentes e saúde",
    t: "Residentes e cuidados de saúde",
    d: "Conte quem mora na casa e como a equipe cuida. Essas respostas montam os POPs de enfermagem, o PAISI e o plano de contingência. Sem tempo de escrever? Em cada assunto você pode mandar foto ou arquivo.",
  },
  sv: {
    n: "Rotina e gestão",
    t: "Rotina, nutrição, contrato e gestão",
    d: "Conte como a casa funciona no dia a dia. Essas respostas montam o regimento interno, o contrato, o plano de trabalho e os documentos da cozinha. Sem tempo de escrever? Em cada assunto você pode mandar foto ou arquivo.",
  },
};

/** Texto da etapa "Quem atende" na ILPI. */
export const EQUIPE_ILPI = {
  t: "Equipe da casa",
  d: "Cadastre todas as pessoas que trabalham na casa, com cargo, carga horária e turno. Elas entram no plano de trabalho, no organograma e nas escalas.",
  /** Quem cadastrar, por nível (04/12, pedido da Ester: dar ênfase à equipe multiprofissional). */
  grupos: [
    { nivel: "Nível superior", quem: "Médico, enfermeiro, nutricionista, fisioterapeuta, psicólogo, assistente social, terapeuta ocupacional." },
    { nivel: "Nível médio", quem: "Técnicos de enfermagem, cuidadores de idosos, administrativo." },
    { nivel: "Nível fundamental", quem: "Cozinha, auxiliar de serviços gerais, limpeza, lavanderia, manutenção." },
  ],
  ajuda: "E qualquer outra pessoa que trabalha na casa: contratada, autônoma, voluntária ou de empresa terceirizada.",
  /** Lista da equipe em arquivo: com ela, não precisa cadastrar uma por uma. */
  lista: {
    chave: "ilpiEquipe",
    rotulo: "Prefere mandar a lista da equipe?",
    dica: "Planilha de funcionários, escala ou foto da lista, com nome, cargo, conselho, vínculo, carga horária e turno. Com o arquivo, você não precisa cadastrar uma por uma.",
  },
};

const PROCEDIMENTOS = [
  "Curativos",
  "Sonda vesical",
  "Sonda nasoenteral",
  "Gastrostomia",
  "Aspiração de vias aéreas",
  "Oxigenoterapia",
  "Glicemia capilar",
  "Insulina",
  "Medicação injetável",
  "Contenção mecânica",
  "Cuidados paliativos",
  "Outro",
  "Nenhum desses",
];

const COZINHA_NA_CASA = ["Na cozinha da casa", "Parte na casa, parte de fora"];

const complemento = (chave: string, exemplos: string): ArquivoIlpi => ({
  chave,
  rotulo: "Prefere mandar foto ou arquivo?",
  dica: `Com o arquivo, você não precisa escrever as respostas deste assunto. Ex.: ${exemplos} Pode ser modelo em branco ou com os dados pessoais cobertos.`,
});

const PLANTA_SIM = "Tenho e vou enviar";
const SISTEMA = "Sistema no computador";
const ENXOVAL_COBRADO = "A casa, com taxa de enxoval";
const SEM_PLANTA = { campo: "planta", igual: ["Não tenho, ou a casa mudou depois da planta"] };

export const PERGUNTAS_ILPI: Record<EtapaIlpi, BlocoIlpi[]> = {
  ap: [
    {
      titulo: "Residentes e acomodações",
      complemento: complemento("ilpiResidentes", "Ficha de admissão, lista de documentos pedidos à família, critérios de admissão."),
      ajuda: "Grau I: independente. Grau II: precisa de ajuda em até três atividades do dia. Grau III: precisa de ajuda em todas. Digite só números.",
      campos: [
        { id: "capacidade", tipo: "numero", rotulo: "Quantos residentes a casa comporta?", obrigatorio: true },
        { id: "grau1", tipo: "numero", rotulo: "Residentes de grau I hoje", obrigatorio: true },
        { id: "grau2", tipo: "numero", rotulo: "Residentes de grau II hoje", obrigatorio: true },
        { id: "grau3", tipo: "numero", rotulo: "Residentes de grau III hoje", obrigatorio: true },
        {
          id: "modalidades",
          tipo: "multipla",
          rotulo: "Como a casa atende?",
          dica: "Marque todas as que valem.",
          opcoes: ["Longa permanência", "Acolhimento temporário", "Centro-dia (day use)"],
          obrigatorio: true,
        },
        { id: "centroDia", tipo: "texto", rotulo: "Horário do centro-dia", exemplo: "De segunda a sexta, das 8h às 18h", mostrarSe: { campo: "modalidades", igual: ["Centro-dia (day use)"] }, obrigatorio: true },
        { id: "adaptacao", tipo: "texto", rotulo: "A casa tem período de adaptação? De quanto tempo?", exemplo: "Sim, 30 dias" },
        { id: "quartos", tipo: "numero", rotulo: "Quantos quartos?", obrigatorio: true },
        { id: "quartosTipo", tipo: "multipla", rotulo: "Tipos de quarto", opcoes: ["Individual", "Duplo", "Coletivo (3 ou mais)"], obrigatorio: true },
        { id: "banheiros", tipo: "numero", rotulo: "Quantos banheiros para os residentes?", obrigatorio: true },
        {
          id: "admissao",
          tipo: "textoLongo",
          rotulo: "Quais são os critérios para admitir e para desligar um residente?",
          exemplo: "Aceitamos graus I, II e III. Não aceitamos quem precisa de ventilação mecânica.",
          obrigatorio: true,
        },
        { id: "documentosAdmissao", tipo: "textoLongo", rotulo: "Que documentos a família entrega na admissão?", exemplo: "RG, CPF, cartão do SUS, laudo médico, receitas, cartão de vacina" },
      ],
    },
    {
      // Memorial descritivo (04/12/2026, pedido da Ester): a planta atualizada substitui a descrição
      // dos cômodos e das medidas. O que a planta não mostra (segurança e acessibilidade) é
      // perguntado sempre, e as fotos do espaço continuam obrigatórias.
      titulo: "A casa por dentro",
      ajuda: "Essas respostas montam o memorial descritivo. A planta atualizada já mostra os cômodos e as medidas. Sem planta, descreva a casa aqui.",
      campos: [
        {
          id: "planta",
          tipo: "escolha",
          rotulo: "Você tem a planta ou o projeto arquitetônico da casa como ela está hoje?",
          opcoes: [PLANTA_SIM, "Não tenho, ou a casa mudou depois da planta"],
          obrigatorio: true,
        },
        { id: "pavimentos", tipo: "numero", rotulo: "Quantos andares a casa tem?", mostrarSe: SEM_PLANTA, obrigatorio: true },
        { id: "area", tipo: "numero", rotulo: "Área útil aproximada da casa, em m²", dica: "Confira no certificado do Corpo de Bombeiros. Usamos para calcular a equipe de limpeza.", mostrarSe: SEM_PLANTA },
        {
          id: "comodos",
          tipo: "textoLongo",
          rotulo: "Descreva a casa andar por andar",
          dica: "Cada cômodo, o tamanho aproximado e o que tem nele.",
          exemplo: "Térreo: recepção de 12 m², refeitório de 30 m² com 6 mesas, cozinha de 15 m², 4 quartos duplos com banheiro. Primeiro andar: 6 quartos duplos, 3 banheiros, posto de enfermagem.",
          mostrarSe: SEM_PLANTA,
          obrigatorio: true,
        },
        {
          id: "seguranca",
          tipo: "multipla",
          rotulo: "O que a casa tem para a segurança dos residentes?",
          dica: "A planta não mostra isso. Marque tudo o que existe.",
          opcoes: [
            "Rampa ou elevador entre os andares",
            "Corrimão nos corredores e escadas",
            "Barras de apoio nos banheiros",
            "Piso antiderrapante",
            "Campainha de chamada nos quartos e banheiros",
            "Portas largas para cadeira de rodas",
            "Luz de vigília nos corredores",
            "Nenhum desses",
          ],
          obrigatorio: true,
        },
      ],
      arquivos: [
        {
          chave: "ilpiPlanta",
          rotulo: "Planta ou projeto da casa",
          dica: "Foto, PDF ou Word. Você pode enviar um arquivo por andar.",
          obrigatorio: true,
          mostrarSe: { campo: "planta", igual: [PLANTA_SIM] },
          aceita: "image/*,application/pdf,.doc,.docx",
        },
      ],
    },
    {
      titulo: "Enfermagem",
      complemento: complemento("ilpiEnfermagem", "Folha de sinais vitais, modelo de evolução, avaliações que a equipe já usa."),
      campos: [
        { id: "procedimentos", tipo: "multipla", rotulo: "Quais destes cuidados a equipe faz na casa?", dica: "Cada cuidado marcado ganha um POP.", opcoes: PROCEDIMENTOS, outro: true, obrigatorio: true },
        {
          id: "sinaisVitais",
          tipo: "textoLongo",
          rotulo: "Como é a verificação de sinais vitais e os outros cuidados do dia?",
          exemplo: "Pressão e temperatura às 7h e às 19h. Glicemia dos diabéticos antes do café e do jantar. Tudo anotado no prontuário.",
          obrigatorio: true,
        },
        {
          id: "escalas",
          tipo: "multipla",
          rotulo: "Quais avaliações a equipe já usa?",
          opcoes: [
            "Avaliação geriátrica ampla (AGA)",
            "Índice de Katz (atividades do dia)",
            "Miniexame do estado mental",
            "Escala de Morse (risco de queda)",
            "Escala de Braden (lesão por pressão)",
            "Outro",
            "Nenhuma",
          ],
          outro: true,
          obrigatorio: true,
        },
        { id: "prontuario", tipo: "escolha", rotulo: "Onde a equipe registra a evolução dos residentes?", opcoes: ["Prontuário em papel", SISTEMA, "Outro"], outro: true, obrigatorio: true },
        { id: "sistema", tipo: "texto", rotulo: "Qual é o nome do sistema?", mostrarSe: { campo: "prontuario", igual: [SISTEMA] }, obrigatorio: true },
      ],
    },
    {
      titulo: "Médico e medicamentos",
      complemento: complemento("ilpiMedicamentos", "Foto do armário de medicamentos, folha de horários, regras de entrega pela família."),
      campos: [
        { id: "medico", tipo: "escolha", rotulo: "Quem prescreve os medicamentos dos residentes?", opcoes: ["Médico da casa", "Médico de cada família", "Médico da rede pública", "Outro"], outro: true, obrigatorio: true },
        {
          id: "medicamentos",
          tipo: "textoLongo",
          rotulo: "A casa tem alguma regra própria para os medicamentos?",
          dica: "Escreva só se tiver: data para a família entregar, onde ficam guardados, quem separa e quem dá.",
          exemplo: "A família entrega os remédios do mês até o dia 5. Ficam no posto de enfermagem, em caixas com o nome de cada residente.",
        },
      ],
    },
    {
      titulo: "Urgências e rede de saúde",
      complemento: complemento("ilpiUrgencias", "Fluxo de urgência, lista de telefones, plano de contingência."),
      campos: [
        { id: "emergencia", tipo: "textoLongo", rotulo: "O que a equipe faz numa queda ou num mal súbito?", dica: "Conte o passo a passo, de quem socorre até quem avisa a família.", obrigatorio: true },
        { id: "hospital", tipo: "texto", rotulo: "Para qual hospital, UPA ou ambulância o residente vai?", exemplo: "UPA do Centro e SAMU 192. Quem tem plano vai para o hospital do plano.", obrigatorio: true },
        { id: "ubs", tipo: "texto", rotulo: "Qual é a unidade básica de saúde de referência?", exemplo: "Clínica da Família do bairro", obrigatorio: true },
        { id: "contingencia", tipo: "textoLongo", rotulo: "O que a casa faz se faltar luz, água ou funcionário?", exemplo: "Gerador para a geladeira dos remédios. Caixa d'água de 5 mil litros. Lista de folguistas para cobrir falta." },
        {
          id: "parcerias",
          tipo: "textoLongo",
          rotulo: "A casa tem parcerias?",
          dica: "Com a rede de saúde, igreja, fornecedores, voluntários ou quem faz lazer e oficinas na casa.",
          exemplo: "Visita mensal da equipe da UBS. Missa aos domingos com a igreja do bairro. Oficina de artesanato com voluntárias.",
        },
      ],
    },
  ],
  sv: [
    {
      titulo: "Rotina da casa",
      complemento: complemento("ilpiRotina", "Quadro de horários, regras de visita, termo de saída."),
      campos: [
        { id: "horarios", tipo: "texto", rotulo: "Horário de acordar, de dormir e de silêncio", exemplo: "Acordam às 7h, deitam às 21h, silêncio das 22h às 6h", obrigatorio: true },
        { id: "cronograma", tipo: "textoLongo", rotulo: "Quais são as refeições e os horários do dia?", exemplo: "7h30 café, 9h30 colação, 11h30 almoço, 15h lanche, 18h jantar, 20h ceia", obrigatorio: true },
        { id: "banho", tipo: "texto", rotulo: "Quando são os banhos?", exemplo: "Pela manhã, depois do café. Quem é acamado toma banho no leito." },
        {
          id: "lazer",
          tipo: "textoLongo",
          rotulo: "Quais atividades a casa oferece em cada dia da semana?",
          dica: "Escreva aqui ou envie o cronograma logo abaixo.",
          exemplo: "Segunda: fisioterapia em grupo. Quarta: oficina de memória. Sexta: música.",
          obrigatorio: true,
          ouArquivo: {
            chave: "ilpiCronograma",
            rotulo: "Cronograma de atividades",
            dica: "Foto, PDF ou Word. Pode ser o último cronograma enviado ao Ministério Público ou ao conselho do idoso. Com o arquivo, não precisa escrever.",
            aceita: "image/*,application/pdf,.doc,.docx",
          },
        },
        { id: "festas", tipo: "texto", rotulo: "Quais festas a casa faz no ano?", exemplo: "Aniversariantes do mês, Páscoa, festa junina, Natal" },
        { id: "esteticos", tipo: "texto", rotulo: "Quem corta cabelo, barba e unhas, e de quanto em quanto tempo?" },
        { id: "visitasHorario", tipo: "texto", rotulo: "Dias e horários de visita", exemplo: "Todos os dias, das 14h às 17h", obrigatorio: true },
        { id: "visitasRegras", tipo: "textoLongo", rotulo: "Quais são as regras para os visitantes?", exemplo: "Assinar o livro na entrada, não trazer comida sem avisar a enfermagem, no máximo 2 visitantes por vez", obrigatorio: true },
        { id: "saidas", tipo: "texto", rotulo: "O residente pode sair com a família? Como?", exemplo: "Sim, com aviso de 24 horas e assinatura do termo de saída" },
      ],
    },
    {
      titulo: "Cozinha e nutrição",
      complemento: complemento("ilpiCozinha", "Cardápio, lista de dietas, contrato com o fornecedor de refeições."),
      campos: [
        { id: "cozinha", tipo: "escolha", rotulo: "Onde as refeições são preparadas?", opcoes: ["Na cozinha da casa", "Vêm prontas de uma empresa", "Parte na casa, parte de fora"], obrigatorio: true },
        { id: "fornecedor", tipo: "texto", rotulo: "Nome e CNPJ da empresa que fornece as refeições", mostrarSe: { campo: "cozinha", igual: ["Vêm prontas de uma empresa", "Parte na casa, parte de fora"] }, obrigatorio: true },
        {
          id: "dietas",
          tipo: "multipla",
          rotulo: "Quais dietas a cozinha prepara?",
          opcoes: ["Normal", "Branda", "Pastosa", "Líquida", "Para diabéticos", "Sem sal", "Dieta por sonda", "Outro"],
          outro: true,
          obrigatorio: true,
        },
        { id: "sonda", tipo: "escolha", rotulo: "A dieta por sonda é preparada na casa ou vem pronta?", opcoes: ["Preparada na casa", "Vem pronta (industrializada)"], mostrarSe: { campo: "dietas", igual: ["Dieta por sonda"] }, obrigatorio: true },
        { id: "cardapio", tipo: "escolha", rotulo: "Quem monta o cardápio?", opcoes: ["A nutricionista", "A cozinha", "A empresa que fornece", "Outro"], outro: true, obrigatorio: true },
        { id: "agua", tipo: "escolha", rotulo: "Qual água os residentes bebem?", opcoes: ["Filtro ou purificador", "Galão de água mineral", "Outro"], outro: true, obrigatorio: true },
        { id: "oleo", tipo: "texto", rotulo: "Para onde vai o óleo de cozinha usado?", exemplo: "Guardado em garrafa PET e entregue ao ponto de coleta do bairro", mostrarSe: { campo: "cozinha", igual: COZINHA_NA_CASA } },
      ],
    },
    {
      titulo: "Lavanderia e enxoval",
      complemento: complemento("ilpiLavanderia", "Lista de enxoval, fluxo da lavanderia, contrato com a lavanderia."),
      campos: [
        { id: "lavanderia", tipo: "escolha", rotulo: "Onde a roupa é lavada?", opcoes: ["Lavanderia da casa", "Lavanderia terceirizada", "Parte na casa, parte fora"], obrigatorio: true },
        { id: "lavanderiaEmpresa", tipo: "texto", rotulo: "Nome e CNPJ da lavanderia", mostrarSe: { campo: "lavanderia", igual: ["Lavanderia terceirizada", "Parte na casa, parte fora"] }, obrigatorio: true },
        {
          id: "fluxoLavanderia",
          tipo: "textoLongo",
          rotulo: "Como funciona a lavanderia?",
          dica: "Diga quem recolhe a roupa suja, em que horário, como separa a roupa contaminada e como identifica a roupa de cada residente.",
          obrigatorio: true,
        },
        { id: "grauUm", tipo: "textoLongo", rotulo: "Os residentes de grau I lavam as próprias peças íntimas? Como?" },
        {
          id: "enxoval",
          tipo: "escolha",
          rotulo: "Quem fornece roupa de cama, toalhas e roupas?",
          opcoes: ["A casa, sem cobrar à parte", ENXOVAL_COBRADO, "A família, na admissão", "Uma parte cada"],
          obrigatorio: true,
        },
        { id: "enxovalTaxa", tipo: "texto", rotulo: "Valor da taxa de enxoval e quando é cobrada", exemplo: "R$ 600 na admissão", mostrarSe: { campo: "enxoval", igual: [ENXOVAL_COBRADO] }, obrigatorio: true },
        { id: "enxovalNota", tipo: "textoLongo", rotulo: "Qual é a quantidade mínima de peças que a família traz?", exemplo: "7 conjuntos de roupa, 2 toalhas de banho, 2 jogos de cama", mostrarSe: { campo: "enxoval", igual: ["A família, na admissão", "Uma parte cada"] } },
      ],
    },
    {
      titulo: "Contrato com a família",
      complemento: complemento("ilpiContrato", "Contrato atual, tabela de preços, distrato."),
      ajuda: "Essas respostas entram no contrato, nos distratos e no regimento interno.",
      campos: [
        { id: "mensalidade", tipo: "texto", rotulo: "Valor da mensalidade", exemplo: "De R$ 5.500 a R$ 8.000, conforme o grau de dependência", obrigatorio: true },
        { id: "vencimento", tipo: "texto", rotulo: "Dia do vencimento", exemplo: "Dia 10", obrigatorio: true },
        { id: "pagamento", tipo: "multipla", rotulo: "Formas de pagamento", opcoes: ["Pix", "Boleto", "Transferência", "Cartão", "Outro"], outro: true, obrigatorio: true },
        { id: "multa", tipo: "texto", rotulo: "Multa e juros por atraso", exemplo: "2% de multa e 1% de juros ao mês", obrigatorio: true },
        { id: "reajuste", tipo: "texto", rotulo: "Como é o reajuste?", exemplo: "Uma vez por ano, pelo IPCA", obrigatorio: true },
        { id: "insumos", tipo: "escolha", rotulo: "Fraldas, remédios e produtos de higiene entram na mensalidade?", opcoes: ["Sim, tudo entra", "Não, a família fornece todo mês", "Uma parte entra"], obrigatorio: true },
        { id: "insumosNota", tipo: "textoLongo", rotulo: "O que entra na mensalidade e o que a família traz?", mostrarSe: { campo: "insumos", igual: ["Uma parte entra"] }, obrigatorio: true },
        { id: "taxas", tipo: "texto", rotulo: "A casa cobra alguma taxa além da mensalidade?", exemplo: "Taxa de festividades de 10% em junho e dezembro" },
        { id: "avisoPrevio", tipo: "texto", rotulo: "Aviso prévio para a família encerrar o contrato", exemplo: "30 dias", obrigatorio: true },
        { id: "rescisao", tipo: "textoLongo", rotulo: "O que leva a casa a encerrar o contrato?", exemplo: "Atraso de mais de 60 dias, agressão a funcionário, abandono pela família", obrigatorio: true },
        { id: "pertences", tipo: "texto", rotulo: "Prazo para a família retirar os pertences depois da saída", exemplo: "15 dias" },
        { id: "valores", tipo: "escolha", rotulo: "O que a casa faz com joias, dinheiro e cartões do residente?", opcoes: ["Guarda em cofre, com registro", "Não aceita: a família guarda", "Outro"], outro: true, obrigatorio: true },
      ],
    },
    {
      titulo: "Gestão",
      campos: [
        { id: "responsavelLegal", tipo: "texto", rotulo: "Responsável legal da casa", dica: "Quem assina os contratos pela instituição.", obrigatorio: true },
        // Responsável técnico (04/12, pedido da Ester): nome completo, profissão e registro no
        // conselho, sempre obrigatórios, mesmo com documentos anexados.
        { id: "rtNome", tipo: "texto", rotulo: "Nome completo do responsável técnico", dica: "Precisa ter curso superior.", obrigatorio: true, sempre: true },
        { id: "rtProfissao", tipo: "texto", rotulo: "Profissão do responsável técnico", exemplo: "Enfermeira", obrigatorio: true, sempre: true },
        { id: "rtConselho", tipo: "texto", rotulo: "Conselho e número de registro do responsável técnico", exemplo: "COREN-RJ 123456", obrigatorio: true, sempre: true },
        {
          id: "organograma",
          tipo: "textoLongo",
          rotulo: "Quem coordena cada área e a quem responde?",
          dica: "Essa resposta monta o organograma.",
          exemplo: "Diretora geral. Abaixo dela: enfermeira RT (técnicos e cuidadores), nutricionista (cozinha) e coordenadora administrativa (limpeza, lavanderia e recepção).",
          obrigatorio: true,
        },
        { id: "natureza", tipo: "escolha", rotulo: "Natureza da instituição", opcoes: ["Particular, com fins lucrativos", "Filantrópica ou sem fins lucrativos", "Pública"], obrigatorio: true },
        { id: "custeio", tipo: "textoLongo", rotulo: "De onde vem o dinheiro que mantém a casa?", exemplo: "Mensalidade das famílias. Não temos convênio com a prefeitura.", obrigatorio: true },
        { id: "selecao", tipo: "textoLongo", rotulo: "Como a casa contrata e treina a equipe?", exemplo: "Análise de currículo, entrevista, 90 dias de experiência. Treinamento na admissão e todo mês." },
        { id: "metas", tipo: "textoLongo", rotulo: "Quais são as metas da gestão para este ano?", obrigatorio: true },
        { id: "contatos", tipo: "texto", rotulo: "E-mail institucional e site", exemplo: "contato@casa.com.br, www.casa.com.br" },
      ],
      complemento: { chave: "ilpiDocs", rotulo: "Documentos que a casa já tem", dica: "Contrato com a família, regimento, estatuto ou contrato social, escalas, cardápio, alvará, licença sanitária, certificado dos bombeiros. Podem ser modelos em branco ou com os dados pessoais apagados ou cobertos. Usamos só para montar a sua pasta e entender a rotina da casa. Envie em PDF, foto ou Word." },
    },
  ],
};

type Dados = Record<string, unknown>;

const valorDe = (dados: Dados, id: string): string | string[] => {
  const v = dados[id];
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === "string");
  return typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
};

export function campoIlpiVisivel(c: Pick<CampoIlpi, "mostrarSe">, dados: Dados): boolean {
  if (!c.mostrarSe) return true;
  const v = valorDe(dados, c.mostrarSe.campo);
  return Array.isArray(v) ? v.some((x) => c.mostrarSe!.igual.includes(x)) : c.mostrarSe.igual.includes(v);
}

const respondido = (c: CampoIlpi, dados: Dados): boolean => {
  const v = valorDe(dados, c.id);
  if (Array.isArray(v) ? !v.length : !v) return false;
  const marcouOutro = Array.isArray(v) ? v.includes("Outro") : v === "Outro";
  return !(c.outro && marcouOutro && !valorDe(dados, `${c.id}Outro`));
};

/** A pergunta deixa de ser obrigatória quando o anexo que a substitui já subiu. */
export function dispensado(c: CampoIlpi, bloco: BlocoIlpi, temArquivo: (chave: string) => boolean): boolean {
  if (c.ouArquivo && temArquivo(c.ouArquivo.chave)) return true;
  const escrita = c.tipo === "texto" || c.tipo === "textoLongo" || c.tipo === "numero";
  return escrita && !c.sempre && !!bloco.complemento && temArquivo(bloco.complemento.chave);
}

/**
 * Pendências das perguntas que substituem aparelhos e serviços: o rótulo da pergunta e a etapa onde
 * ela está. `temArquivo` diz se o anexo obrigatório já subiu. Bloco escondido não cobra nada.
 */
export function faltasDasPerguntas(
  perguntas: PerguntasDaAtividade,
  dados: Dados,
  temArquivo: (chave: string) => boolean = () => false
): Array<{ texto: string; etapa: EtapaIlpi }> {
  const out: Array<{ texto: string; etapa: EtapaIlpi }> = [];
  for (const etapa of ["ap", "sv"] as const) {
    for (const bloco of perguntas[etapa]) {
      if (!campoIlpiVisivel(bloco, dados)) continue;
      for (const c of bloco.campos) {
        if (c.obrigatorio && campoIlpiVisivel(c, dados) && !respondido(c, dados) && !dispensado(c, bloco, temArquivo)) {
          out.push({ texto: `Falta responder: ${c.rotulo.replace(/[?:.]$/, "")}.`, etapa });
        }
      }
      for (const a of bloco.arquivos ?? []) {
        if (a.obrigatorio && campoIlpiVisivel(a, dados) && !temArquivo(a.chave)) out.push({ texto: `Falta enviar: ${a.rotulo}.`, etapa });
      }
    }
  }
  return out;
}

export const faltasDaIlpi = (dados: Dados, temArquivo?: (chave: string) => boolean) => faltasDasPerguntas(PERGUNTAS_ILPI, dados, temArquivo);

/** Campos de arquivo das perguntas, com o nome que aparece no painel. `nomes` troca o nome de algum anexo. */
export function arquivosDasPerguntas(perguntas: PerguntasDaAtividade, nomes: Record<string, string> = {}): Record<string, string> {
  return Object.fromEntries(
    Object.values(perguntas)
      .flat()
      .flatMap((b) => [
        ...(b.arquivos ?? []).map((a) => [a.chave, a.rotulo]),
        ...b.campos.flatMap((c) => (c.ouArquivo ? [[c.ouArquivo.chave, c.ouArquivo.rotulo]] : [])),
        ...(b.complemento ? [[b.complemento.chave, nomes[b.complemento.chave] ?? `Anexos: ${b.titulo}`]] : []),
      ])
  );
}

/** Todos os campos de arquivo da ILPI, com o nome que aparece no painel. */
export const ARQUIVOS_ILPI: Record<string, string> = arquivosDasPerguntas(PERGUNTAS_ILPI, { ilpiDocs: "Documentos da ILPI" });

/** Seções para o painel: uma por bloco visível, só o que foi respondido. */
export function secoesDasPerguntas(perguntas: PerguntasDaAtividade, dados: Dados): Array<{ titulo: string; linhas: Array<[string, string]> }> {
  return (["ap", "sv"] as const)
    .flatMap((etapa) =>
      perguntas[etapa]
        .filter((bloco) => campoIlpiVisivel(bloco, dados))
        .map((bloco) => ({
          titulo: bloco.titulo,
          linhas: bloco.campos
            .filter((c) => campoIlpiVisivel(c, dados))
            .map((c): [string, string] => {
              const v = valorDe(dados, c.id);
              const outro = valorDe(dados, `${c.id}Outro`) as string;
              const lista = (Array.isArray(v) ? v : v ? [v] : []).map((x) => (x === "Outro" && outro ? outro : x));
              return [c.rotulo, lista.join(", ")];
            })
            .filter(([, v]) => v !== ""),
        }))
    )
    .filter((s) => s.linhas.length);
}

export const secoesDaIlpi = (dados: Dados) => secoesDasPerguntas(PERGUNTAS_ILPI, dados);

/** Profissões que só a ILPI vê, além das da lista geral. */
export const PROFISSOES_ILPI = [
  "Psicóloga",
  "Assistente social",
  "Terapeuta ocupacional",
  "Cuidadora de idosos",
  "Cozinheira",
  "Auxiliar de cozinha",
  "Auxiliar de limpeza",
  "Auxiliar de serviços gerais",
  "Lavadeira",
  "Manutenção",
  "Administrativo",
  "Gestora ou diretora",
];

/** Ambientes que só a ILPI vê, além dos da lista geral. */
export const AMBIENTES_ILPI = [
  "Dormitórios",
  "Banheiros dos residentes",
  "Refeitório",
  "Cozinha",
  "Despensa",
  "Lavanderia",
  "Sala de convivência",
  "Posto de enfermagem",
  "Sala administrativa",
  "Vestiário da equipe",
];
