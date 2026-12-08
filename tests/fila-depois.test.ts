import { describe, expect, it, vi } from "vitest";

const pendurados: Promise<unknown>[] = [];
vi.mock("@vercel/functions", () => ({ waitUntil: vi.fn((p: Promise<unknown>) => void pendurados.push(p)) }));

import { waitUntil } from "@vercel/functions";
import { entregarDepois } from "@/lib/fila";

describe("entrega depois de responder", () => {
  it("entrega a fila ao waitUntil, para a Vercel não congelar o envio ao PastaVISA", async () => {
    vi.stubEnv("PASTAVISA_URL", "");
    vi.stubEnv("PASTAVISA_INTEGRACAO_CHAVE", "");
    entregarDepois();
    expect(waitUntil).toHaveBeenCalledTimes(1);
    await expect(pendurados[0]).resolves.toBeUndefined();
  });
});
