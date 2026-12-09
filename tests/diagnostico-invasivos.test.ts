import { describe, expect, it } from "vitest";
import modelo from "@/modelos/diagnostico-inicial.json";
import { definicaoSchema, type Dados } from "@/lib/definicao";
import { calcularPendencias, etapasVisiveis } from "@/lib/regras";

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
  });

  it("quem vai ampliar conta a obra", () => {
    expect(faltam(base)).toEqual(expect.arrayContaining(["obraMudanca", "obraInicio", "obraArquiteto"]));
    expect(faltam({ ...base, situacao: "Já funciono" })).not.toContain("obraMudanca");
  });
});
