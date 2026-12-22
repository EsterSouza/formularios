import { describe, expect, it } from "vitest";
import { marcarSemCnpj, removerAparelho, removerPessoa, trocarCnpj, trocarPapel } from "@/lib/pasta/ajustes";
import { secoesDaResposta } from "@/lib/pasta/leitura";
import { bloqueios, calcularPendencias } from "@/lib/pasta/pendencias";

const travas = (r: object) => bloqueios(calcularPendencias(r, {})).map((x) => x.texto);
const secao = (r: object, titulo: string) => Object.fromEntries(secoesDaResposta(r as Record<string, unknown>, null).find((s) => s.titulo === titulo)?.linhas ?? []);
const pessoa = (nome: string) => ({ nome, prof: "Biomédica", vinc: "CLT", num: "1", uf: "RJ" });

describe("mudanças que mexem em mais de um ponto da resposta (22/12/2026)", () => {
  it("remover alguém da equipe não troca quem faz cada serviço", () => {
    const r = {
      papel: "admin",
      equipe: [pessoa("Ana"), pessoa("Bia"), pessoa("Carla")],
      servicos: [
        { proc: "Toxina botulínica", quem: ["e1"], ap: "" },
        { proc: "Limpeza de pele", quem: ["e2", "e0"], ap: "" },
        { proc: "Skinbooster", quem: ["e0"], ap: "" },
      ],
    };
    removerPessoa(r, 0);
    expect(secao(r, "Serviços")).toMatchObject({ "Toxina botulínica": "Bia", "Limpeza de pele": "Carla" });
    // Quem só tinha a Ana fica sem ninguém e trava.
    expect(travas(r).filter((x) => x.includes("quem faz"))).toEqual(['Falta dizer quem faz "Skinbooster".']);
  });

  it("rascunho antigo que aponta para pessoa que não existe mais trava", () => {
    expect(travas({ papel: "admin", equipe: [pessoa("Bia")], servicos: [{ proc: "Limpeza de pele", quem: ["e2"] }] })).toContain('Falta dizer quem faz "Limpeza de pele".');
  });

  it("administradora sai dos serviços", () => {
    const r = { papel: "equipe", eu: pessoa("Dona"), equipe: [pessoa("Bia")], servicos: [{ proc: "Limpeza de pele", quem: ["eu", "e0"], ap: "" }] };
    trocarPapel(r, "admin");
    expect(r.servicos[0].quem).toEqual(["e0"]);
    const antigo = { ...r, servicos: [{ proc: "Limpeza de pele", quem: ["eu"] }] };
    expect(secao(antigo, "Serviços")["Limpeza de pele"] ?? "").not.toContain("Dona");
    expect(travas(antigo)).toContain('Falta dizer quem faz "Limpeza de pele".');
  });

  it("quem trabalha sozinha não trava pela equipe que cadastrou antes", () => {
    const r = { papel: "sozinha", eu: pessoa("Eu"), equipe: [{ nome: "" }] };
    expect(travas(r).filter((x) => x.includes("pessoa 1"))).toEqual([]);
    expect(travas({ ...r, papel: "equipe" }).filter((x) => x.includes("pessoa 1")).length).toBeGreaterThan(0);
  });

  it("remover o aparelho limpa o serviço que usava", () => {
    const r = { aparelhos: [{ id: "a1" }, { id: "a2" }], servicos: [{ quem: [], ap: "a1" }, { quem: [], ap: "a2" }] };
    removerAparelho(r, 0);
    expect(r.servicos.map((s) => s.ap)).toEqual(["", "a2"]);
  });

  it("trocar o CNPJ apaga os dados da Receita; mudar só a pontuação não", () => {
    const rf = { cnpj: "11222333000181", razao: "Empresa velha", end: "Rua velha" };
    const cad = { cnpj: "11222333000181", semCnpj: false, rf: rf as unknown, confere: "sim", difer: "" };
    trocarCnpj(cad, "11.222.333/0001-81");
    expect(cad.rf).toBe(rf);
    expect(travas({ cad })).not.toContain("Falta buscar o CNPJ na Receita Federal.");
    expect(travas({ cad: { ...cad, cnpj: "11444777000161" } })).toContain("Falta buscar o CNPJ na Receita Federal.");
    // Busca antiga, sem o número guardado: CNPJ que não existe trava.
    expect(travas({ cad: { ...cad, rf: { razao: "X" }, cnpj: "123" } })).toContain("Falta buscar o CNPJ na Receita Federal.");
    trocarCnpj(cad, "11444777000161");
    expect(cad).toMatchObject({ rf: null, confere: "" });
  });

  it("sem CNPJ vale o que a cliente digitou, não a busca anterior", () => {
    const cad = { cnpj: "11222333000181", semCnpj: false, rf: { razao: "Velha", fantasia: "Velha", end: "Rua velha" } as unknown, confere: "sim", difer: "", fantasia: "Nova", endereco: "Rua nova" };
    expect(secao({ cad: { ...cad, semCnpj: true } }, "Cadastro")).toMatchObject({ "Nome fantasia": "Nova", "Endereço": "Rua nova" });
    expect(secao({ cad: { ...cad, semCnpj: true } }, "Cadastro")).not.toHaveProperty("Razão social");
    marcarSemCnpj(cad, true);
    expect(cad.rf).toBeNull();
  });

  it('"Não tenho essa informação" mostra o nome digitado e não trava por CNPJ escondido', () => {
    const r = { papel: "admin", terc: [{ serv: "Dedetização", nome: "Mata Tudo", cnpj: "123", ns: true }], est: { coleta: "Coleta X", coletaCnpj: "123", nsColeta: true } };
    expect(secao(r, "Estrutura")).toMatchObject({ "Dedetização": "Mata Tudo · CNPJ: não tem a informação", "Empresa de coleta": "Coleta X · CNPJ: não tem a informação" });
    expect(travas(r).filter((x) => /dedetiza|coleta de res/.test(x))).toEqual([]);
  });
});
