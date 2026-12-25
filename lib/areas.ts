/**
 * Uma cor por área (Ester, 25/12/2026): a dela em rosa, alimentos em verde, a parceira no azul da
 * marca. Só no painel, pela classe `area-<chave>`: o que a cliente vê segue azul (decisão dela).
 */
export const AREAS = [
  { chave: "saude", titulo: "Saúde, beleza e ILPI", quem: "Ester Caiafa" },
  { chave: "alimentos", titulo: "Alimentos", quem: "Ana Roberta" },
  { chave: "farmacia", titulo: "Farmácia e distribuidora", quem: "Consultora parceira" },
] as const;
export type Area = (typeof AREAS)[number]["chave"];
