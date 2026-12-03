# Formulários

Plataforma própria de formulários da Ester. Marca única TreinaVISA; a consultora que assina
(Ester Caiafa ou Ana Roberta, consultoras sanitárias) muda só na aparência. Plano e fases em
[docs/PLANO.md](docs/PLANO.md). Nasceu em 03/12/2026, a partir do formulário da Pasta Personalizada
do PastaVISA (PV-037).

## Regras

- Toda mensagem e todo texto em português do Brasil.
- Texto que a cliente lê segue o modelo da Ester: "Digite seu CNPJ e puxaremos as outras informações
  direto da Receita Federal. Confira as informações antes de enviar." Imperativo, curto, claro, sem
  travessão. Pendência começa por "Falta…".
- Texto não leva largura máxima em caracteres (`max-width` em `ch`).
- O que falta trava o envio. Onde a pessoa pode não saber, o campo oferece "Não tenho essa
  informação" e a equipe recebe o aviso interno.
- Formulário novo é definição em JSON (`lib/definicao.ts`), não código novo.
- Nunca gravar chave, token, senha ou dado de cliente no repositório. Ele está **público** até a
  plataforma ficar pronta (decisão de 03/12/2026); depois vira privado.

## Rodar

- `npm install`, `npx prisma db push`, `npm run dev` (porta 3200).
- Exemplo: `POST http://localhost:3200/api/dev/semear` devolve um link de teste (só fora de produção).
- `npm test`.
