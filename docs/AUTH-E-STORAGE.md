# Login e arquivos por env

O FichaVISA vai sair do Supabase junto com o PastaVISA e continua na Vercel. Até o corte, o mesmo
build roda nos dois mundos, e duas envs escolhem qual. **Sem elas, nada muda:** o app segue no
Supabase Auth e no Supabase Storage, como sempre. O contrato de envs é o mesmo do PastaVISA.

| env | valores | sem a env |
|---|---|---|
| `AUTH_PROVIDER` | `supabase`, `keycloak` | `supabase` |
| `FILE_STORAGE_DRIVER` | `supabase`, `s3` | local no computador; `supabase` na Vercel com o Supabase configurado |

## Login (`AUTH_PROVIDER`)

O código do app só conhece `lib/auth/authorization.ts` (`requireAdmin`, `requireRole`,
`isAuthConfigured`) e o `middleware.ts`. O painel continua só de `admin` nos dois mundos.

| | `supabase` | `keycloak` |
|---|---|---|
| Envs | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `APP_URL`, `SESSION_SECRET` |
| Entrar | e-mail e senha em `/login` (`POST /api/auth/login`) | botão em `/login` → `GET /api/auth/login` → Keycloak → `GET /api/auth/callback` |
| Sessão | cookies do Supabase | cookie `fv_session`, JWT assinado com `SESSION_SECRET`, 8 horas |
| Papel | `app_metadata.role` | client roles do `OIDC_CLIENT_ID` no access token (`resource_access.<client>.roles`) |
| Sair | `/api/auth/logout` | `/api/auth/logout`, que também encerra a sessão do Keycloak |

No Keycloak (realm `treinavisa`), o client `formularios` é confidencial, com PKCE S256, e precisa de:

- os client roles `admin` e `operador`, dados às mesmas pessoas do PastaVISA (papel de realm não vale);
- `APP_URL/api/auth/callback` nos redirect URIs e `APP_URL/login` nos post logout redirect URIs.

`SESSION_SECRET` tem no mínimo 32 caracteres. Sem ele, o painel responde 503 e os formulários
públicos seguem funcionando.

## Arquivos (`FILE_STORAGE_DRIVER`)

O código do app só conhece `lib/armazenamento.ts`; o navegador usa `lib/uploadDireto.ts`.

| | `supabase` | `s3` |
|---|---|---|
| Envs | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET` (padrão `pasta-visa`) | `S3_ENDPOINT`, `S3_REGION` (padrão `garage`), `S3_BUCKET` (padrão `pastavisa`), `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` |
| Referência gravada | `supabase://pasta-visa/storage/formularios/...` | `s3://pastavisa/storage/formularios/...` |
| Arquivo grande | `uploadToSignedUrl` do Supabase | PUT numa URL pré-assinada (15 minutos), com tipo e tamanho na assinatura |
| Baixar no painel | URL assinada do Supabase (10 minutos) | URL pré-assinada de GET (10 minutos) |

- A chave do arquivo (`storage/formularios/<id da resposta>/...`) é a mesma nos dois mundos.
- O app grava a referência na forma do driver ativo e **lê as duas formas**. Quem busca o arquivo é
  sempre o driver ativo, com a mesma chave: uma referência `supabase://` antiga continua abrindo
  com o `s3`, desde que o arquivo tenha sido copiado para o bucket com a mesma chave.
- As referências ficam em `Resposta.arquivos` e, copiadas, em `Evento.payload` (o que segue para o
  PastaVISA).
- O S3 é path-style (`S3_ENDPOINT/<bucket>/<chave>`). Como o navegador fala direto com o bucket,
  ele precisa de **CORS** para o endereço do app: `PUT` (com `Content-Type`) e `GET`.

## Testar o destino

Num ambiente com `AUTH_PROVIDER=keycloak`, `FILE_STORAGE_DRIVER=s3` e as envs das tabelas acima:

1. Entrar no painel pelo botão de `/login`; uma conta sem o papel `admin` volta com "Esta conta não
   tem acesso ao painel".
2. Abrir um link de cliente, anexar um arquivo pequeno (até 4 MB, passa pela rota) e um grande
   (vai direto ao bucket), e enviar.
3. No painel, abrir o formulário, ver os arquivos e baixar o pacote.
