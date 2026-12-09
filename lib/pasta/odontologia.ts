/**
 * Perguntas da pasta personalizada de clínica ou consultório odontológico (PV-052, 07/12/2026,
 * pedido da Ester).
 *
 * Quando a cliente marca a atividade no Cadastro, a etapa "Serviços" dá lugar às perguntas da
 * clínica. A etapa "Aparelhos" continua: autoclave, equipo e raio X entram pela busca na Anvisa.
 * As respostas ficam em `resposta.odonto`.
 *
 * Base: as 45 perguntas da sessão de pastas personalizadas, enxugadas pela Ester em 07/12, e o
 * GUIA DE ESTUDO · Odontologia no Rio de Janeiro (103 páginas), que segue a RDC 1.002/2025.
 * - Ficou só o que muda o documento da pasta. O que o fiscal só confere na vistoria (metragem,
 *   lupa, garrafa vazia no fim do dia) não é perguntado.
 * - O que já é perguntado em outra etapa não se repete: equipe e CRO, aparelhos com marca e
 *   modelo, empresa de coleta, abrigo de resíduos, laboratório de prótese (terceirizados).
 * - Quase tudo é de marcar. Escrever, só o hospital de referência e o serviço para acidente com
 *   material biológico, que entram nos protocolos com nome e telefone.
 * - A classe da sala sai da sedação (guia, p. 66), não do jeito que a clínica funciona.
 * - RT substituto: a RDC pede quando há mais de um dentista (art. 5º, § 1º); no estado do Rio, a
 *   SES-RJ 1.219/2015 pede sempre (guia, pp. 55 e 64). A tela não fala do RJ (pedido da Ester, 07/12).
 */

import {
  arquivosDasPerguntas,
  secoesDasPerguntas,
  faltasDasPerguntas,
  type ArquivoIlpi,
  type PerguntasDaAtividade,
} from "./ilpi";

export const ATIVIDADE_ODONTO = "Clínica ou consultório odontológico";

export const ROTULOS_ODONTO = {
  ap: {
    n: "Aparelhos",
    t: "Seus aparelhos",
    d: "Digite o nome ou o registro de cada aparelho e escolha na lista: autoclave, equipo, raio X, compressor e os outros.",
  },
  sv: {
    n: "Odontologia",
    t: "Como a clínica atende",
    d: "Marque como a clínica funciona. Essas respostas montam os POPs, o PGRSS, o plano de proteção radiológica e os protocolos de emergência.",
  },
};

/** Funções da equipe odontológica, além da lista geral (cirurgiã-dentista já está nela). */
export const PROFISSOES_ODONTO = [
  "Técnica em saúde bucal (TSB)",
  "Auxiliar em saúde bucal (ASB)",
  "Técnica em prótese dentária (TPD)",
  "Recepcionista",
  "Auxiliar de limpeza",
];

export const TERCEIRIZADOS_ODONTO = ["Laboratório de prótese", "Esterilização do instrumental", "Laudo e testes do raio X"];

const SEDACAO = ["Óxido nitroso", "Sedação por via oral", "Sedação endovenosa"];
const HARMONIZACAO = "Harmonização orofacial (toxina, preenchedor, bioestimulador, fios)";
const CIRURGIA_ESTETICA = "Cirurgia estética orofacial";
const TERCEIRIZADA = "Empresa terceirizada";
const RAIO_X = ["Intraoral fixo", "Portátil de mão", "Panorâmico ou cefalométrico", "Tomógrafo"];
const FILME = "Filme, com câmara escura";
const QUANTIDADE = ["Até 5", "6 a 10", "11 a 20", "Mais de 20"];
const ESTIMATIVA = "Se ainda não abriu, faça uma estimativa.";

const PROCEDIMENTOS = [
  "Clínica geral e restauração",
  "Endodontia (canal)",
  "Periodontia",
  "Extração simples",
  "Extração de siso",
  "Implante",
  "Enxerto ósseo",
  "Prótese",
  "Ortodontia fixa",
  "Alinhadores",
  "Odontopediatria",
  "Clareamento",
  HARMONIZACAO,
  CIRURGIA_ESTETICA,
  "Laser ou terapia fotodinâmica",
  "PRF",
  "Tratamento de DTM",
  "Pacientes com necessidades especiais",
  "Outro",
];

const anexo = (chave: string, rotulo: string, dica: string, mostrarSe?: ArquivoIlpi["mostrarSe"]): ArquivoIlpi => ({ chave, rotulo, dica, mostrarSe });

export const PERGUNTAS_ODONTO: PerguntasDaAtividade = {
  ap: [],
  sv: [
    {
      titulo: "Como a clínica funciona",
      campos: [
        {
          id: "tipo",
          tipo: "escolha",
          rotulo: "Como a clínica funciona?",
          obrigatorio: true,
          opcoes: [
            "Consultório com uma sala de atendimento",
            "Clínica com 2 ou mais consultórios",
            "Consultório coletivo, com boxes na mesma sala",
            "Centro cirúrgico odontológico",
            "Só radiologia odontológica",
          ],
        },
        { id: "equipos", tipo: "numero", rotulo: "Quantos equipos (cadeiras completas) existem?", obrigatorio: true },
        {
          id: "dentistas",
          tipo: "multipla",
          rotulo: "Mais de um dentista atende no espaço?",
          dica: "Marque todas as formas que existem.",
          obrigatorio: true,
          opcoes: ["Não, só um dentista", "Sim, sócios", "Sim, dentistas contratados", "Sim, aluguel de sala ou de horário (coworking)", "Sim, outorga de uso"],
        },
        { id: "licenca", tipo: "escolha", rotulo: "A clínica já tem licença sanitária?", obrigatorio: true, opcoes: ["Sim", "Não, vai pedir a primeira"] },
        {
          id: "fora",
          tipo: "multipla",
          rotulo: "Atende fora da clínica?",
          obrigatorio: true,
          opcoes: ["Não", "Em domicílio", "Em hospital", "Em unidade móvel", "Em escola ou empresa"],
        },
        {
          id: "laboratorio",
          tipo: "escolha",
          rotulo: "Tem laboratório de prótese dentro da clínica?",
          obrigatorio: true,
          opcoes: ["Não", "Sim, só para a clínica", "Sim, e atende dentistas de fora"],
        },
      ],
      arquivos: [anexo("odLicenca", "Foto da licença sanitária", "Foto, PDF ou Word da licença atual.", { campo: "licenca", igual: ["Sim"] })],
    },
    {
      titulo: "Procedimentos",
      campos: [
        { id: "procedimentos", tipo: "multipla", rotulo: "Marque o que a clínica faz.", obrigatorio: true, outro: true, opcoes: PROCEDIMENTOS },
        {
          id: "quemHarmoniza",
          tipo: "multipla",
          rotulo: "Quem faz a harmonização ou a cirurgia estética orofacial?",
          obrigatorio: true,
          daEquipe: true,
          mostrarSe: { campo: "procedimentos", igual: [HARMONIZACAO, CIRURGIA_ESTETICA] },
        },
      ],
    },
    {
      titulo: "Responsáveis",
      campos: [
        { id: "rt", tipo: "escolha", rotulo: "Quem é o responsável técnico (RT)?", dica: "Precisa ser cirurgião-dentista.", obrigatorio: true, daEquipe: true },
        {
          id: "rtSubstituto",
          tipo: "escolha",
          rotulo: "Quem é o RT substituto?",
          dica: "Com mais de um dentista, a vigilância pede um RT substituto.",
          obrigatorio: true,
          daEquipe: true,
          opcoes: ["Não tem substituto"],
        },
      ],
    },
    {
      titulo: "Anestesia, sedação e medicamentos",
      campos: [
        {
          id: "sedacao",
          tipo: "multipla",
          rotulo: "Que anestesia ou sedação usa?",
          obrigatorio: true,
          opcoes: ["Só anestesia local", ...SEDACAO],
        },
        {
          id: "quemSeda",
          tipo: "multipla",
          rotulo: "Quem faz a sedação?",
          obrigatorio: true,
          opcoes: ["O próprio dentista, habilitado em sedação", "Médico anestesista", "Equipe terceirizada"],
          mostrarSe: { campo: "sedacao", igual: SEDACAO },
        },
        {
          id: "emergencia",
          tipo: "multipla",
          rotulo: "Quais destes equipamentos a clínica tem?",
          obrigatorio: true,
          opcoes: ["Monitor multiparâmetro", "Oxímetro", "Oxigênio", "DEA (desfibrilador)", "Aspirador", "Capnógrafo", "Nenhum desses"],
          mostrarSe: { campo: "sedacao", igual: SEDACAO },
        },
        {
          id: "suporteVida",
          tipo: "multipla",
          rotulo: "Quem tem curso de suporte básico de vida?",
          obrigatorio: true,
          daEquipe: true,
          opcoes: ["Ninguém ainda"],
        },
        { id: "controlados", tipo: "multipla", rotulo: "Usa medicamento controlado?", obrigatorio: true, outro: true, opcoes: ["Não", "Midazolam", "Diazepam", "Outro"] },
        {
          id: "geladeira",
          tipo: "escolha",
          rotulo: "Tem geladeira para medicamento ou produto injetável?",
          obrigatorio: true,
          opcoes: ["Não", "Sim, só para isso", "Sim, junto com outras coisas"],
        },
      ],
    },
    {
      titulo: "Limpeza e esterilização do instrumental",
      campos: [
        {
          id: "processamento",
          tipo: "escolha",
          rotulo: "Onde o instrumental é limpo e esterilizado?",
          obrigatorio: true,
          opcoes: ["Bancada dentro do consultório", "Sala só para isso", "Duas salas (suja e limpa)", TERCEIRIZADA],
        },
        {
          id: "terceirizaParte",
          tipo: "escolha",
          rotulo: "Manda todo o material para a empresa?",
          dica: "Cadastre a empresa em Empresas terceirizadas, na etapa Estrutura.",
          obrigatorio: true,
          opcoes: ["Todo o material", "Só parte do material"],
          mostrarSe: { campo: "processamento", igual: [TERCEIRIZADA] },
        },
        {
          id: "autoclaveVacuo",
          tipo: "escolha",
          rotulo: "A autoclave tem bomba de vácuo (classe B)?",
          dica: "Cadastre a autoclave na etapa Aparelhos.",
          obrigatorio: true,
          opcoes: ["Sim", "Não", "Não sei"],
          mostrarSe: { campo: "processamento", igual: ["Bancada dentro do consultório", "Sala só para isso", "Duas salas (suja e limpa)"] },
        },
        {
          id: "autoclave60",
          tipo: "escolha",
          rotulo: "A autoclave tem mais de 60 litros?",
          obrigatorio: true,
          opcoes: ["Não", "Sim", "Não sei"],
          mostrarSe: { campo: "processamento", igual: ["Bancada dentro do consultório", "Sala só para isso", "Duas salas (suja e limpa)"] },
        },
        {
          id: "itens",
          tipo: "multipla",
          rotulo: "Quais destes itens existem?",
          obrigatorio: true,
          opcoes: [
            "Cuba ultrassônica",
            "Cuba com conector para canulados",
            "Seladora",
            "Lupa de 8 vezes ou mais",
            "Pistola de água sob pressão",
            "Ar comprimido para secar",
            "Incubadora de indicador biológico",
            "Nenhum desses",
          ],
        },
        { id: "imersao", tipo: "escolha", rotulo: "Deixa algum material de molho para desinfetar?", obrigatorio: true, opcoes: ["Não", "Sim"] },
        {
          id: "embalagem",
          tipo: "multipla",
          rotulo: "Que embalagem usa para esterilizar?",
          obrigatorio: true,
          opcoes: ["Grau cirúrgico", "Papel crepado", "Tecido de algodão", "Caixa metálica perfurada"],
        },
        {
          id: "lubrificacao",
          tipo: "escolha",
          rotulo: "Como lubrifica as canetas de alta e baixa rotação?",
          obrigatorio: true,
          opcoes: ["Spray", "Máquina lubrificadora", "Não lubrifica"],
        },
        { id: "deFora", tipo: "escolha", rotulo: "Esteriliza material de outro dentista ou de outra clínica?", obrigatorio: true, opcoes: ["Não", "Sim"] },
        { id: "pacientes", tipo: "escolha", rotulo: "Quantos pacientes atende por dia?", dica: ESTIMATIVA, obrigatorio: true, opcoes: QUANTIDADE },
        { id: "kits", tipo: "escolha", rotulo: "Quantos kits de instrumental tem?", dica: ESTIMATIVA, obrigatorio: true, opcoes: QUANTIDADE },
      ],
      arquivos: [
        anexo(
          "odRotulos",
          "Foto dos rótulos do detergente enzimático e dos indicadores",
          "Do detergente enzimático, do indicador biológico e do integrador. Assim você não precisa escrever as marcas."
        ),
      ],
    },
    {
      titulo: "Equipo e água",
      ajuda: "Cadastre o equipo na etapa Aparelhos.",
      campos: [
        { id: "aguaOrigem", tipo: "escolha", rotulo: "De onde vem a água do equipo?", obrigatorio: true, opcoes: ["Da garrafa (reservatório) do equipo", "Direto da rede"] },
        { id: "aguaTipo", tipo: "escolha", rotulo: "Que água usa?", obrigatorio: true, opcoes: ["Da torneira", "Filtrada", "Destilada"] },
        {
          id: "filtro",
          tipo: "escolha",
          rotulo: "Usa filtro ou purificador?",
          obrigatorio: true,
          opcoes: ["Não", "Sim, com manutenção por empresa", "Sim, a clínica troca o filtro"],
        },
        { id: "mangueiras", tipo: "escolha", rotulo: "Usa produto para desinfetar as mangueiras do equipo?", obrigatorio: true, opcoes: ["Sim", "Não", "Não sei"] },
        {
          id: "compressor",
          tipo: "escolha",
          rotulo: "Onde fica o compressor?",
          obrigatorio: true,
          opcoes: ["No consultório, com caixa acústica", "No consultório, sem caixa acústica", "Em sala ou abrigo só dele", "Na área externa"],
        },
      ],
    },
    {
      titulo: "Raio X",
      ajuda: "Cadastre cada aparelho de raio X na etapa Aparelhos.",
      campos: [
        { id: "raioX", tipo: "multipla", rotulo: "Tem raio X?", obrigatorio: true, opcoes: ["Não tem", ...RAIO_X] },
        {
          id: "raioXSala",
          tipo: "escolha",
          rotulo: "O raio X intraoral fica em sala com um só equipo?",
          obrigatorio: true,
          opcoes: ["Sim", "Não"],
          mostrarSe: { campo: "raioX", igual: ["Intraoral fixo"] },
        },
        {
          id: "revelacao",
          tipo: "multipla",
          rotulo: "Como as imagens são reveladas?",
          obrigatorio: true,
          opcoes: ["Sensor digital", "Placa de fósforo", FILME],
          mostrarSe: { campo: "raioX", igual: RAIO_X },
        },
        {
          id: "radiografias",
          tipo: "escolha",
          rotulo: "Quantas radiografias faz por semana?",
          dica: "Faça uma estimativa.",
          obrigatorio: true,
          opcoes: ["Até 10", "11 a 30", "31 a 60", "Mais de 60"],
          mostrarSe: { campo: "raioX", igual: RAIO_X },
        },
        {
          id: "supervisor",
          tipo: "escolha",
          rotulo: "Quem é o supervisor de proteção radiológica?",
          obrigatorio: true,
          daEquipe: true,
          mostrarSe: { campo: "raioX", igual: RAIO_X },
        },
        {
          id: "supervisorSubstituto",
          tipo: "escolha",
          rotulo: "Quem é o substituto do supervisor?",
          obrigatorio: true,
          daEquipe: true,
          opcoes: ["Ainda não tem"],
          mostrarSe: { campo: "raioX", igual: RAIO_X },
        },
        {
          id: "avental",
          tipo: "escolha",
          rotulo: "Tem avental de chumbo com protetor de tireoide para cada aparelho?",
          obrigatorio: true,
          opcoes: ["Sim", "Não"],
          mostrarSe: { campo: "raioX", igual: RAIO_X },
        },
        {
          id: "raioXCadastro",
          tipo: "escolha",
          rotulo: "O raio X está cadastrado na vigilância sanitária?",
          obrigatorio: true,
          opcoes: ["Sim", "Não", "Não sei"],
          mostrarSe: { campo: "raioX", igual: RAIO_X },
        },
      ],
      arquivos: [anexo("odLaudo", "Laudo radiométrico e testes do aparelho", "Foto, PDF ou Word do último laudo.", { campo: "raioX", igual: RAIO_X })],
    },
    {
      titulo: "Resíduos",
      ajuda: "A empresa de coleta e o abrigo de resíduos ficam na etapa Estrutura.",
      campos: [
        {
          id: "amalgama",
          tipo: "escolha",
          rotulo: "Usa amálgama?",
          obrigatorio: true,
          opcoes: ["Não", "Sim", "Não usa, mas guarda resíduo antigo"],
        },
        {
          id: "revelador",
          tipo: "escolha",
          rotulo: "O que faz com o revelador e o fixador usados?",
          obrigatorio: true,
          opcoes: ["Uma empresa coleta", "Neutraliza antes de descartar", "Descarta na pia", "Não sei"],
          mostrarSe: { campo: "revelacao", igual: [FILME] },
        },
      ],
    },
    {
      titulo: "Emergência e prontuário",
      campos: [
        {
          id: "hospital",
          tipo: "texto",
          rotulo: "Hospital ou UPA de referência para emergência",
          dica: "Nome e telefone.",
          obrigatorio: true,
        },
        {
          id: "acidente",
          tipo: "texto",
          rotulo: "Onde atender acidente com agulha ou sangue",
          dica: "Nome e telefone. Costuma ser a UPA, o hospital ou o centro de referência do município.",
          obrigatorio: true,
        },
        { id: "prontuario", tipo: "escolha", rotulo: "O prontuário é em papel ou eletrônico?", obrigatorio: true, opcoes: ["Papel", "Eletrônico", "Os dois"] },
        { id: "sistema", tipo: "texto", rotulo: "Qual sistema usa?", mostrarSe: { campo: "prontuario", igual: ["Eletrônico", "Os dois"] } },
      ],
    },
  ],
};

export const faltasDaOdonto = (dados: Record<string, unknown>, temArquivo?: (chave: string) => boolean) => faltasDasPerguntas(PERGUNTAS_ODONTO, dados, temArquivo);
export const secoesDaOdonto = (dados: Record<string, unknown>) => secoesDasPerguntas(PERGUNTAS_ODONTO, dados);
export const ARQUIVOS_ODONTO: Record<string, string> = arquivosDasPerguntas(PERGUNTAS_ODONTO);
