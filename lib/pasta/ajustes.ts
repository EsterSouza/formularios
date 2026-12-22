/**
 * Mudanças que mexem em mais de um ponto da resposta. Cada uma altera `r` no lugar (a tela já
 * trabalha numa cópia). Sem elas, sobrava dado velho escondido que ia para a pasta (22/12/2026).
 */

type Servico = { quem: string[]; ap: string };
type Cadastro = { cnpj: string; semCnpj: boolean; rf: unknown; confere: string; difer: string };

const digitos = (s: string) => s.replace(/\D/g, "");

/** `quem` guarda a posição da pessoa ("e2"): ao remover uma, as de baixo sobem uma posição. */
export function removerPessoa(r: { equipe: unknown[]; servicos: Servico[] }, indice: number) {
  r.equipe.splice(indice, 1);
  for (const s of r.servicos) {
    s.quem = (s.quem ?? []).flatMap((k) => {
      if (k === "eu") return [k];
      const i = Number(k.slice(1));
      return i === indice ? [] : [`e${i > indice ? i - 1 : i}`];
    });
  }
}

/** O serviço que usava o aparelho volta para "Não usa aparelho". */
export function removerAparelho(r: { aparelhos: Array<{ id: string }>; servicos: Servico[] }, indice: number) {
  const [saiu] = r.aparelhos.splice(indice, 1);
  for (const s of r.servicos) if (saiu && s.ap === saiu.id) s.ap = "";
}

/** A administradora não atende: sai dos serviços em que estava. */
export function trocarPapel(r: { papel: string; servicos: Servico[] }, papel: string) {
  r.papel = papel;
  if (papel === "admin") for (const s of r.servicos) s.quem = (s.quem ?? []).filter((k) => k !== "eu");
}

function esquecerReceita(cad: Cadastro) {
  cad.rf = null;
  cad.confere = "";
  cad.difer = "";
}

/** Outro número: os dados da Receita eram da empresa anterior. Mudar só a pontuação não apaga nada. */
export function trocarCnpj(cad: Cadastro, cnpj: string) {
  if (digitos(cnpj) !== digitos(cad.cnpj)) esquecerReceita(cad);
  cad.cnpj = cnpj;
}

export function marcarSemCnpj(cad: Cadastro, semCnpj: boolean) {
  cad.semCnpj = semCnpj;
  if (semCnpj) esquecerReceita(cad);
}
