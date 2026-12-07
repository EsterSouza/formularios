import { describe, expect, it } from "vitest";
import { emailDoLink } from "@/lib/pasta/emailDoLink";

const base = { saudacao: "Prezada", nome: "Caroline Santos", link: "https://formularios.treinavisa.com.br/pasta/abc-123", origem: "https://formularios.treinavisa.com.br" };

describe("e-mail com o link da pasta", () => {
  it("põe o link no botão, o nome na saudação e a logo pública", () => {
    const html = emailDoLink(base);
    expect(html).toContain('href="https://formularios.treinavisa.com.br/pasta/abc-123"');
    expect(html).toContain("Prezada <strong>Caroline Santos</strong>,");
    expect(html).toContain('src="https://formularios.treinavisa.com.br/compartilhar/logo-treinavisa.png"');
    expect(html).not.toContain("data:image");
  });

  it("escapa o que a Ester digita", () => {
    const html = emailDoLink({ ...base, nome: 'Ana <b>"X"</b>', link: 'https://x.com/?a=1&b="2"' });
    expect(html).toContain("Ana &lt;b&gt;&quot;X&quot;&lt;/b&gt;");
    expect(html).toContain('href="https://x.com/?a=1&amp;b=&quot;2&quot;"');
  });

  it("lista o que a cliente separa e não usa travessão", () => {
    const html = emailDoLink(base);
    for (const item of ["CPF de quem fez a compra", "CNPJ do estabelecimento", "Logo da empresa", "Fotos de todos os ambientes", "Não tenho essa informação"]) {
      expect(html).toContain(item);
    }
    expect(html).not.toMatch(/[—–]/);
  });
});
