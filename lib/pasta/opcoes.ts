/**
 * Listas do formulário próprio da Pasta Personalizada, tiradas do protótipo v2
 * (`docs/formulario-proprio/prototipo-formulario-v2.html`) com os ajustes de
 * 30/11 (seção 3.9 do handoff do formulário). A tela do PV-037 e as pendências
 * calculadas no servidor leem daqui, para as duas nunca divergirem.
 */

export const ATIVIDADES = [
  "ILPI",
  "Clínica/Centro de Estética",
  "Salão/Estúdio de embelezamento",
  "Consultório de saúde",
  "Clínica de saúde em geral, exceto odontologia",
  // PV-052 (07/12/2026): perguntas próprias em lib/pasta/odontologia.ts (ATIVIDADE_ODONTO).
  "Clínica ou consultório odontológico",
  "Outra",
];

export const ATIVIDADE_EMBELEZAMENTO = "Salão/Estúdio de embelezamento";

/** Região: só as caixas; "quais regiões" é facultativo desde 30/11. */
export const REGIOES = ["Facial", "Corporal", "Capilar", "Íntima"];

/** Via: facultativa, pode marcar mais de uma (30/11). */
export const VIAS = [
  "Não se aplica",
  "Tópica",
  "Oral",
  "Intradérmica",
  "Subcutânea",
  "Intramuscular",
  "Intravenosa",
  "Intraóssea",
  "Vaginal",
  "Anal ou retal",
  "Outra",
];

export const AMBIENTES = [
  "Recepção ou espera",
  "Sala de atendimento",
  "Consultório",
  "Banheiro",
  "Copa",
  "DML",
  "Expurgo",
  "Sala de esterilização",
  "Abrigo de resíduos",
  "Área externa",
];

export const CATALOGO_SERVICOS = [
  "Limpeza de pele", "Dermaplaning", "Peeling químico", "Peeling físico (microdermoabrasão)",
  "Peeling ultrassônico", "Microagulhamento e drug delivery", "Radiofrequência",
  "Radiofrequência microagulhada", "Ultrassom estético", "HIFU (ultrassom micro e macrofocado)",
  "Jato de plasma", "LEDterapia e fotobiomodulação", "Laser de túlio 1927 nm", "Depilação a laser",
  "Depilação a luz pulsada", "Epilação com cera", "Criolipólise", "Endermoterapia e vacuoterapia",
  "Corrente russa e eletroestimulação", "Drenagem linfática", "Massagem modeladora",
  "Massagem relaxante e terapêutica", "Ventosaterapia", "Gessoterapia", "Carboxiterapia",
  "Hidrolipoclasia não aspirativa", "Lipo enzimática", "Mesoterapia e intradermoterapia",
  "Terapia capilar", "Toxina botulínica", "Preenchimento com ácido hialurônico", "Rinomodelação",
  "Bioestimulador de colágeno", "Skinbooster", "Fios de PDO", "Harmonização glútea",
  "PEIM (escleroterapia com glicose)", "Aplicação de enzimas", "Coleta e processamento de PRP e PRF",
  "Ozonioterapia", "Ninfomodelação sem cortes", "Clareamento íntimo", "Inserção de DIU",
  "Inserção de implante contraceptivo", "Administração de medicamentos",
  "Avaliação e tratamento de feridas", "Coleta de material biológico", "Consulta de enfermagem",
  "Micropigmentação", "Design de sobrancelhas", "Extensão de cílios", "Lash lifting",
  "Manicure e pedicure", "Auriculoterapia",
];

/** Serviços de saúde: somem do catálogo quando a atividade é embelezamento. */
export const SERVICOS_SAUDE = new Set([
  "Microagulhamento e drug delivery", "Radiofrequência microagulhada", "Jato de plasma",
  "Laser de túlio 1927 nm", "Carboxiterapia", "Hidrolipoclasia não aspirativa", "Lipo enzimática",
  "Mesoterapia e intradermoterapia", "Toxina botulínica", "Preenchimento com ácido hialurônico",
  "Rinomodelação", "Bioestimulador de colágeno", "Skinbooster", "Fios de PDO", "Harmonização glútea",
  "PEIM (escleroterapia com glicose)", "Aplicação de enzimas", "Coleta e processamento de PRP e PRF",
  "Ozonioterapia", "Ninfomodelação sem cortes", "Clareamento íntimo", "Inserção de DIU",
  "Inserção de implante contraceptivo", "Administração de medicamentos",
  "Avaliação e tratamento de feridas", "Coleta de material biológico", "Consulta de enfermagem",
]);

export const PROFISSOES = [
  "Biomédica", "Enfermeira", "Esteticista", "Farmacêutica", "Fisioterapeuta", "Médica",
  "Cirurgiã-dentista", "Nutricionista", "Técnica de enfermagem", "Outra",
];

/** Conselho de cada profissão. Sem conselho (esteticista, outra), não se pede número. */
export const CONSELHO: Record<string, string> = {
  Biomédica: "CRBM", Enfermeira: "COREN", "Técnica de enfermagem": "COREN", Farmacêutica: "CRF",
  Fisioterapeuta: "CREFITO", Médica: "CRM", "Cirurgiã-dentista": "CRO", Nutricionista: "CRN",
  // Equipe de nível superior da ILPI (04/12).
  Psicóloga: "CRP", "Assistente social": "CRESS", "Terapeuta ocupacional": "CREFITO",
  // Serviço de alimentação (05/12).
  "Técnica em nutrição": "CRN",
  // Equipe odontológica (07/12): TSB, ASB e TPD também se inscrevem no CRO.
  "Técnica em saúde bucal (TSB)": "CRO",
  "Auxiliar em saúde bucal (ASB)": "CRO",
  "Técnica em prótese dentária (TPD)": "CRO",
};

/** Terceirizados que toda pasta pede: aparecem sempre e não podem ser removidos (03/12). */
export const TERCEIRIZADOS_FIXOS = ["Dedetização", "Limpeza da caixa d'água"];
export const TERCEIRIZADOS = [...TERCEIRIZADOS_FIXOS, "Manutenção do ar-condicionado", "Lavanderia", "Manutenção de equipamentos", "Outro"];

/** Confere os dois dígitos verificadores do CNPJ (só números). */
export function cnpjValido(cnpj: string): boolean {
  const d = cnpj.replace(/\D/g, "");
  if (!/^\d{14}$/.test(d) || /^(\d)\1+$/.test(d)) return false;
  const dv = (base: string) => {
    const pesos = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const resto = base.split("").reduce((soma, n, i) => soma + Number(n) * pesos[i], 0) % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  const d1 = dv(d.slice(0, 12));
  return d1 === Number(d[12]) && dv(d.slice(0, 12) + d1) === Number(d[13]);
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Palavras que, sozinhas ou com "facial", "corporal", "em geral", não dizem qual procedimento é. */
const VAGOS = /^(peelings?|lasers?|cilios|estetica|preenchimentos?|bioestimuladore?s?|procedimentos?|tratamentos?|massagens?|depilacao|limpeza|enzimas?|fios|aparelhos?)( (faciais|facial|corporais|corporal|em geral|esteticos?|esteticas?|diversos|diversas|variados|variadas|avancados|avancadas))?$/;

/**
 * Diz o que falta quando o serviço é geral demais para a pasta, ou null se está bom.
 * "Injetáveis" e "harmonização" sempre pedem quais; "laser de luz pulsada" e
 * "vapor de ozônio" passam (03/12). O que está no catálogo nunca é vago.
 */
export function servicoVago(proc: string): string | null {
  const p = semAcento(proc);
  if (!p || CATALOGO_SERVICOS.some((c) => semAcento(c) === p)) return null;
  if (/,|;|\betc\b|\be outros\b|\be outras\b/.test(p)) return "Cadastre um serviço por vez.";
  if (/^(injet|harmoniza)/.test(p) || VAGOS.test(p)) return "Escreva quais procedimentos você faz, um em cada serviço.";
  return null;
}

export const noCatalogo = (proc: string) => CATALOGO_SERVICOS.some((c) => semAcento(c) === semAcento(proc));
export { semAcento };

/** Versões da Pasta Personalizada, com os nomes do planner comercial (`FormatStep`). */
export const VERSOES_PASTA: Array<[string, string, string]> = [
  ["Pasta digital", "Pasta digital", "Você recebe os arquivos para usar e imprimir."],
  ["Impressa em preto e branco + digital", "Impressa em preto e branco + digital", "Enviamos a pasta impressa e você recebe os arquivos."],
  ["Impressa colorida + digital", "Impressa colorida + digital", "Enviamos a pasta impressa e você recebe os arquivos."],
];

/** Versão vinda da compra, já no nome da lista; texto que não dá para reconhecer volta vazio. */
export function versaoDaCompra(versao: string | null | undefined): string {
  const v = (versao || "").toLowerCase();
  if (/colorid/.test(v)) return VERSOES_PASTA[2][0];
  if (/preto/.test(v)) return VERSOES_PASTA[1][0];
  if (/digital/.test(v)) return VERSOES_PASTA[0][0];
  return "";
}
