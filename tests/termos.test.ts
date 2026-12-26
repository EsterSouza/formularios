import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/compartilhar/termos/[versao]/route";
import { TERMOS_VERSAO_ATUAL, termosDaVersao, versaoDosTermos } from "@/lib/pasta/termos";

const abrir = (versao: string) => GET(new NextRequest(`http://localhost/compartilhar/termos/${versao}`), { params: { versao } });

describe("versões do termo de contratação", () => {
  it("quem ainda não aceitou vê a atual; aceite antigo, sem versão, continua na 1", () => {
    expect(versaoDosTermos({})).toBe(TERMOS_VERSAO_ATUAL);
    expect(versaoDosTermos({ termos: false })).toBe(TERMOS_VERSAO_ATUAL);
    expect(versaoDosTermos({ termos: true })).toBe(1);
    expect(versaoDosTermos({ termos: true, termosVersao: 2 })).toBe(2);
    expect(versaoDosTermos({ termos: false, termosVersao: 1 })).toBe(1);
    expect(versaoDosTermos({ termos: true, termosVersao: 99 })).toBe(1);
  });

  it("a versão 2 mantém as cláusulas 1, 2, 6, 7 e 8 da versão 1 e tem as dez", () => {
    const clausula = (versao: number, n: number) => termosDaVersao(versao)!.split(/(?=<h4>)/).find((c) => c.startsWith(`<h4>${n}. `));
    for (const n of [1, 2, 6, 7, 8]) expect(clausula(2, n)).toBe(clausula(1, n));
    for (let n = 1; n <= 10; n++) expect(clausula(2, n)).toBeTruthy();
  });

  it("abre o texto público de cada versão e responde 404 no resto", async () => {
    const res = await abrir("2");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain(`<!--termo-->${termosDaVersao(2)}<!--/termo-->`);
    for (const ruim of ["3", "0", "x", "constructor"]) expect((await abrir(ruim)).status).toBe(404);
  });
});
