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
- Formulário novo é definição em JSON (`lib/definicao.ts`), não código novo. A exceção é a Pasta
  Personalizada, formulário especial com tela própria (`/formulario/<token>`, `lib/pasta/`,
  `components/pasta/`), até o motor genérico ter os campos especiais.
- Link fixo da pasta: `formularios.treinavisa.com.br/pasta`, igual para todas as clientes (decisão
  de 03/12/2026). Um formulário por CPF ou CNPJ; sem venda ligada, o envio só segue para o PastaVISA
  depois que a Ester confirma o pagamento. Regras em `lib/pasta/fixo.ts`.
- CPF nunca em claro no banco, no log ou na resposta à cliente (`lib/pasta/cpf.ts`). CPF inteiro só
  pela rota de administradora.
- Painel `/formularios` só para `admin` (Supabase Auth do PastaVISA). Rota interna nova chama
  `requireAdmin`; caminho público novo exige editar `scripts/check-public-boundary.mjs`.
- Login e arquivos têm dois mundos, escolhidos por env até o app sair do Supabase:
  `AUTH_PROVIDER=supabase|keycloak` e `FILE_STORAGE_DRIVER=supabase|s3`. Código novo não chama o
  Supabase nem o S3 direto: login passa por `lib/auth/authorization.ts`, arquivo por
  `lib/armazenamento.ts`. Contrato em [docs/AUTH-E-STORAGE.md](docs/AUTH-E-STORAGE.md).
- Nunca gravar chave, token, senha ou dado de cliente no repositório. Ele está **público** até a
  plataforma ficar pronta (decisão de 03/12/2026); depois vira privado.

## Rodar

- `npm install`, `npx prisma db push`, `npm run dev` (porta 3200). Copie `.env.example` para `.env`
  e preencha (Supabase do PastaVISA para o login, `FORMULARIOS_SEGREDO`).
- Exemplo: `POST http://localhost:3200/api/dev/semear` devolve um link de teste do motor genérico e
  um da Pasta Personalizada (só fora de produção).
- `npm test` (usa `prisma/teste.db`, recriado a cada rodada), `npm run lint`, `npx tsc --noEmit`,
  `npm run check:public-boundary`.
- Produção em Postgres: `DATABASE_URL=postgresql://...` faz o Prisma usar
  `prisma/schema.supabase.prisma` (schema `formularios`). Os dois schemas mudam juntos
  (`tests/schema.test.ts` confere).
