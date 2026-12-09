/**
 * Storage por env (`FILE_STORAGE_DRIVER`): escolha do driver, as duas formas de referência e a
 * URL pré-assinada do S3. Nada aqui fala com a rede: assinar é conta local.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { aceitaUploadDireto, createSignedStorageUpload, montarRef, parseRef, refDaResposta, signedStorageDownloads, storageDriver } from "@/lib/armazenamento";

const ENVS = ["FILE_STORAGE_DRIVER", "VERCEL", "SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_STORAGE_BUCKET", "S3_BUCKET"];
const limpo = () => ENVS.forEach((e) => vi.stubEnv(e, ""));
const s3DeTeste = () => {
  limpo();
  vi.stubEnv("FILE_STORAGE_DRIVER", "s3");
  vi.stubEnv("S3_ENDPOINT", "https://storage.exemplo.test");
  vi.stubEnv("S3_REGION", "garage");
  vi.stubEnv("S3_ACCESS_KEY_ID", "chave-de-teste");
  vi.stubEnv("S3_SECRET_ACCESS_KEY", "segredo-de-teste");
};

afterEach(() => vi.unstubAllEnvs());

describe("escolha do driver de Storage", () => {
  it("sem a env, é o de sempre: local no computador, Supabase na Vercel configurada", () => {
    limpo();
    expect(storageDriver()).toBe("local");
    expect(aceitaUploadDireto()).toBe(false);
    vi.stubEnv("VERCEL", "1");
    expect(storageDriver()).toBe("local");
    vi.stubEnv("SUPABASE_URL", "https://projeto.supabase.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "chave-de-teste");
    expect(storageDriver()).toBe("supabase");
    expect(aceitaUploadDireto()).toBe(true);
  });

  it("FILE_STORAGE_DRIVER escolhe supabase ou s3; valor desconhecido não muda nada", () => {
    limpo();
    vi.stubEnv("FILE_STORAGE_DRIVER", "supabase");
    expect(storageDriver()).toBe("supabase");
    vi.stubEnv("FILE_STORAGE_DRIVER", "S3");
    expect(storageDriver()).toBe("s3");
    vi.stubEnv("FILE_STORAGE_DRIVER", "outro");
    expect(storageDriver()).toBe("local");
  });

  it("s3 vence mesmo com o Supabase configurado na Vercel", () => {
    limpo();
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("SUPABASE_URL", "https://projeto.supabase.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "chave-de-teste");
    vi.stubEnv("FILE_STORAGE_DRIVER", "s3");
    expect(storageDriver()).toBe("s3");
  });
});

describe("referência de arquivo", () => {
  it("lê as duas formas e recusa o resto", () => {
    expect(parseRef("supabase://pasta-visa/storage/formularios/r1/logo/a.png")).toEqual({ driver: "supabase", bucket: "pasta-visa", caminho: "storage/formularios/r1/logo/a.png" });
    expect(parseRef("s3://pastavisa/storage/formularios/r1/logo/a.png")).toEqual({ driver: "s3", bucket: "pastavisa", caminho: "storage/formularios/r1/logo/a.png" });
    expect(parseRef("S3://pastavisa/x")?.driver).toBe("s3");
    for (const ruim of ["storage/formularios/r1/a.png", "https://pastavisa/x", "s3://pastavisa", "s3:///x", "", null, undefined]) expect(parseRef(ruim)).toBeNull();
  });

  it("grava na forma do driver ativo, com o bucket de cada mundo", () => {
    limpo();
    expect(montarRef("supabase", "storage/formularios/r1/a.png")).toBe("supabase://pasta-visa/storage/formularios/r1/a.png");
    expect(montarRef("s3", "storage/formularios/r1/a.png")).toBe("s3://pastavisa/storage/formularios/r1/a.png");
    vi.stubEnv("S3_BUCKET", "outro");
    expect(montarRef("s3", "storage/formularios/r1/a.png")).toBe("s3://outro/storage/formularios/r1/a.png");
  });

  it("a ref da resposta vale nas duas formas, só no bucket e na área certos", () => {
    limpo();
    expect(refDaResposta("supabase://pasta-visa/storage/formularios/r1/logo/a.png", "r1")).toBe(true);
    expect(refDaResposta("s3://pastavisa/storage/formularios/r1/logo/a.png", "r1")).toBe(true);
    expect(refDaResposta("s3://pasta-visa/storage/formularios/r1/logo/a.png", "r1")).toBe(false);
    expect(refDaResposta("supabase://pastavisa/storage/formularios/r1/logo/a.png", "r1")).toBe(false);
    expect(refDaResposta("s3://pastavisa/storage/formularios/r2/logo/a.png", "r1")).toBe(false);
    expect(refDaResposta("s3://pastavisa/storage/output/r1/a.docx", "r1")).toBe(false);
    expect(refDaResposta("s3://pastavisa/storage/formularios/r1/../r2/a.png", "r1")).toBe(false);
    expect(refDaResposta("s3://pastavisa/x/storage/formularios/r1/a.png", "r1")).toBe(false);
  });
});

describe("driver s3", () => {
  it("upload direto: URL pré-assinada de PUT, path-style, com tipo e tamanho na assinatura", async () => {
    s3DeTeste();
    const assinado = await createSignedStorageUpload("r1/projeto/planta baixa.pdf", { tipo: "application/pdf", tamanho: 12_000_000 });
    expect(assinado?.ref).toBe("s3://pastavisa/storage/formularios/r1/projeto/planta_baixa.pdf");
    const envio = assinado!.envio as { url: string; headers: Record<string, string> };
    const url = new URL(envio.url);
    expect(url.origin).toBe("https://storage.exemplo.test");
    expect(url.pathname).toBe("/pastavisa/storage/formularios/r1/projeto/planta_baixa.pdf");
    expect(url.searchParams.get("X-Amz-Algorithm")).toBe("AWS4-HMAC-SHA256");
    expect(url.searchParams.get("X-Amz-Credential")).toMatch(/^chave-de-teste\/\d{8}\/garage\/s3\/aws4_request$/);
    expect(url.searchParams.get("X-Amz-SignedHeaders")!.split(";")).toEqual(["content-length", "content-type", "host"]);
    expect(Number(url.searchParams.get("X-Amz-Expires"))).toBe(900);
    // Nada que o navegador não mande sozinho: sem checksum do SDK na URL.
    expect([...url.searchParams.keys()].filter((k) => /checksum/i.test(k))).toEqual([]);
    expect(envio.headers).toEqual({ "Content-Type": "application/pdf" });
    expect(envio.url).not.toContain("segredo-de-teste");
  });

  it("sem as chaves do S3, o upload direto falha em vez de assinar errado", async () => {
    s3DeTeste();
    vi.stubEnv("S3_SECRET_ACCESS_KEY", "");
    await expect(createSignedStorageUpload("r1/projeto/a.pdf", { tipo: "application/pdf", tamanho: 10 })).rejects.toThrow(/S3_ENDPOINT/);
  });

  it("links de leitura: as duas formas de ref saem do bucket do S3, com a mesma chave", async () => {
    s3DeTeste();
    const links = await signedStorageDownloads([
      "s3://pastavisa/storage/formularios/r1/logo/a.png",
      "supabase://pasta-visa/storage/formularios/r1/logo/b.png",
      "storage/formularios/r1/logo/local.png",
      "s3://outro-bucket/storage/formularios/r1/logo/c.png",
    ]);
    expect(new URL(links[0]!).pathname).toBe("/pastavisa/storage/formularios/r1/logo/a.png");
    expect(new URL(links[1]!).pathname).toBe("/pastavisa/storage/formularios/r1/logo/b.png");
    expect(new URL(links[0]!).searchParams.get("X-Amz-Expires")).toBe("600");
    expect(links.slice(2)).toEqual([null, null]);
  });
});

describe("driver supabase", () => {
  it("upload direto sem a chave pública devolve null (a rota responde 503)", async () => {
    limpo();
    vi.stubEnv("FILE_STORAGE_DRIVER", "supabase");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    vi.stubEnv("SUPABASE_ANON_KEY", "");
    expect(await createSignedStorageUpload("r1/projeto/a.pdf")).toBeNull();
  });
});
