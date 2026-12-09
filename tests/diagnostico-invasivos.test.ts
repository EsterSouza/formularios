import { describe, expect, it } from "vitest";
import modelo from "@/modelos/diagnostico-inicial.json";
import { definicaoSchema, type Dados } from "@/lib/definicao";
import { alertasDe, calcularPendencias, etapasVisiveis } from "@/lib/regras";

const def = definicaoSchema.parse(modelo);
const NC = "Não cirúrgicos: injeta, infiltra ou punciona";
const CI = "Cirúrgicos: corta, retira, enxerta ou dá ponto";
const base: Dados = { atividade: "Clínica, consultório ou serviço de saúde", situacao: "Já funciono e vou ampliar ou reformar" };
const etapas = (d: Dados) => etapasVisiveis(def, d).map(({ etapa }) => etapa.id);
const faltam = (d: Dados) => calcularPendencias(def, d).map((p) => p.campo).filter(Boolean);

describe("diagnóstico inicial: procedimento invasivo (09/12/2026)", () => {
  it("sem procedimento invasivo, a etapa nem aparece", () => {
    expect(etapas({ ...base, invasivosTipo: ["Não tenho procedimento invasivo"] })).not.toContain("invasivos");
  });

  it("só não cirúrgico pergunta a lista e a anestesia, sem a parte de cirurgia", () => {
    const f = faltam({ ...base, invasivosTipo: [NC] });
    expect(f).toEqual(expect.arrayContaining(["naoCirurgicos", "anestesiaSedacao"]));
    expect(f).not.toContain("cirurgicos");
    expect(f).not.toContain("estruturaCirurgica");
  });

  it("cirúrgico abre a estrutura, os registros e os documentos da cirurgia", () => {
    const f = faltam({ ...base, invasivosTipo: [CI] });
    expect(f).toEqual(
      expect.arrayContaining(["cirurgicos", "anestesiaSedacao", "profissaoCirurgia", "salaCirurgica", "estruturaCirurgica", "registrosCirurgia", "documentosCirurgia"])
    );
    expect(f).not.toContain("naoCirurgicos");
  });

  it("a planta da sala dispensa as medidas", () => {
    const cir = { ...base, invasivosTipo: [CI] };
    expect(faltam(cir)).toContain("salaCirurgica");
    expect(faltam({ ...cir, plantaSala: ["planta.pdf"] })).not.toContain("salaCirurgica");
    // A planta mandada em "Como funciona" também vale.
    expect(faltam({ ...cir, plantaAtual: ["planta.pdf"] })).not.toContain("salaCirurgica");
  });

  it("Outro marcado na lista pede o texto", () => {
    const cir = { ...base, invasivosTipo: [CI], cirurgicos: ["Outro"] };
    const p = calcularPendencias(def, cir).find((x) => x.campo === "cirurgicos");
    expect(p?.texto).toMatch(/Falta escrever qual é/);
    expect(calcularPendencias(def, { ...cir, _outro: { cirurgicos: "Ninfoplastia" } }).find((x) => x.campo === "cirurgicos")).toBeUndefined();
  });

  it("monta os pontos de atenção de uma clínica que amplia e faz cirurgia", () => {
    const alertas = alertasDe(def, {
      ...base,
      invasivosTipo: [CI, NC],
      naoCirurgicos: ["Toxina botulínica", "Preenchimento corporal (glúteo)"],
      anestesiaSedacao: ["Anestesia local com injeção"],
      profissaoCirurgia: ["Médico"],
      esterilizacao: "Não",
      estruturaCirurgica: ["Sala de limpeza (DML)", "Abrigo de lixo"],
      documentosCirurgia: ["Termo de consentimento do paciente"],
      registrosCirurgia: ["CNES", "Diretor técnico médico"],
      obraInicio: "2026-12-18",
      aparelhos: ["Laser"],
    });
    expect(alertas).toEqual(
      expect.arrayContaining([
        "A obra começa em 18/12/2026.",
        "Faz cirurgia e não esteriliza no local nem terceiriza.",
        "Faz preenchimento de glúteo: conferir o produto usado e a estrutura.",
        "Cirurgia sem contrato com hospital de retaguarda.",
        "Cirurgia sem pia de escovação fora da sala.",
        "Usa aparelho (Laser): pedir registro na Anvisa e manutenção.",
      ])
    );
    expect(alertas.join(" ")).not.toMatch(/sedação|diretor técnico|Cirurgia feita por/);
  });

  it("o que ainda não foi respondido não vira ponto de atenção", () => {
    const alertas = alertasDe(def, { ...base, invasivosTipo: [CI] });
    expect(alertas.filter((a) => a.startsWith("Cirurgia sem"))).toEqual([]);
  });

  it("sem nada marcado, nenhum ponto de atenção aparece", () => {
    expect(alertasDe(def, { atividade: "Clínica ou centro de estética", situacao: "Já funciono", aparelhos: ["Nenhum"] })).toEqual([]);
  });

  it("o município vem do CNPJ", () => {
    const cnpj = def.etapas.flatMap((e) => e.campos).find((c) => c.id === "cnpj");
    expect(cnpj?.receita).toMatchObject({ municipio: "municipio", endereco: "endereco", socios: "socios", cnaes: "cnaes" });
  });

  it("quem vai ampliar conta a obra", () => {
    expect(faltam(base)).toEqual(expect.arrayContaining(["obraMudanca", "obraInicio", "obraArquiteto"]));
    expect(faltam({ ...base, situacao: "Já funciono" })).not.toContain("obraMudanca");
  });
});
