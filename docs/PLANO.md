# Formulários: a plataforma própria de formulários

Decisão da Ester em 03/12/2026: um projeto separado, "o nosso forms.app", que centraliza todos os
formulários que vão para clientes e leads, com ligação com o ERP, o PastaVISA e o InspecVISA.

## Decisões de 03/12/2026 (Ester)

- **Os formulários são um app próprio** (este repositório). O serviço da Pasta Sanitária
  Personalizada (planejamento, geração, entrega) continua no PastaVISA, que **recebe** as respostas
  por integração. A integração com o ERP vem depois.
- **Hospedagem:** banco no Supabase do PastaVISA, num schema separado `formularios`
  (`prisma/schema.supabase.prisma`); projeto na Vercel do Michel; endereço
  `formularios.treinavisa.com.br`. Local continua em SQLite. Nada disso foi criado ainda.
- **Login do painel:** Supabase Auth do mesmo projeto do PastaVISA (mesmos usuários). O painel é só
  de quem tem `app_metadata.role = "admin"`: o middleware barra e cada rota interna confere de novo
  com `requireAdmin`.
- **A pasta personalizada entra como "formulário especial", com tela própria** (`/formulario/<token>`,
  trazida do PV-036/PV-037 do PastaVISA). O motor genérico de definição JSON ainda não faz listas
  repetíveis com referência cruzada (equipe, aparelhos, serviços que apontam uns para os outros),
  upload, assinatura, busca na Receita e na Anvisa. O motor genérico continua para os formulários
  simples (`/f/<token>`). Quando ele ganhar esses campos, a pasta pode virar definição.

### Modelo de dados da pasta (a solução mais simples que mantém uma tabela de respostas)

- `Formulario` ganhou `especial`: `"pasta-personalizada"` marca a tela própria, sem definição JSON
  (o motor genérico recusa abrir esse convite). A resposta especial fica com `versaoId` vazio.
- `Convite` guarda o link e a compra: hash do token, nome, e-mail, `produto` (a versão da pasta),
  `refExterna` (id da venda, único por formulário) e o CPF (máscara, HMAC e cifrado), mais as
  tentativas de CPF (`liberarErros`, `liberarBloqueadoAte`). Link novo troca o hash no mesmo convite.
- `Resposta` guarda o que a cliente mandou: `dados` (a resposta no formato do PV-037), `arquivos`
  (chave, ref do Storage, nome, tipo, tamanho), aceite (`aceiteEm`, `aceiteNome`), estado (`parcial`
  ou `enviada`), `travadaEm` (produção começou no PastaVISA) e as versões `versaoDados` e
  `versaoArquivos`, que fazem as gravações condicionais (duas abas, fotos em paralelo, envio só com
  o que foi conferido). A resposta nasce junto com o link, para os arquivos terem área própria
  (`storage/formularios/<id da resposta>/`) desde o primeiro upload.
- A tela da cliente continua recebendo o estado como "rascunho" ou "enviada" (o nome que a tela do
  PastaVISA usa); no banco é `parcial` ou `enviada`, igual ao motor genérico.
- Envio grava um `Evento` com destino `pastavisa` no formato do contrato
  `POST {PASTAVISA_URL}/api/integracao/formularios` (origemId, compra, dados, arquivos com a ref,
  pendências, aceite; nunca o CPF). `lib/fila.ts` entrega com `Authorization: Bearer
  {PASTAVISA_INTEGRACAO_CHAVE}`; sem as duas variáveis, só guarda. 200 e 201 entregam; 400, 409 e 413
  recusam de vez; o resto tenta de novo. Envio novo da mesma resposta substitui o pendente.

## O que entra

- Pasta Sanitária Personalizada (hoje no PastaVISA como PV-037; vira o primeiro modelo grande).
- Triagem depois da compra da vistoria.
- Triagem depois da compra da Consultoria 360.
- Formulários da Ana Roberta (pasta personalizada de alimentos, triagem da vistoria e da consultoria),
  assinados por ela, dentro da marca TreinaVISA.
- Marketing: captação de lead, com origem do anúncio.
- Pesquisa de satisfação, NPS, feedback e avaliação.

- **Link fixo da pasta** (decisão da Ester, 03/12/2026): `formularios.treinavisa.com.br/pasta`, um
  link só para todas as clientes, no lugar do link por venda. O botão do ERP e a ferramenta do
  Hamtaro foram descartados: o Hamtaro só manda esse link. A cliente digita nome, e-mail e CPF ou
  CNPJ (com CNPJ, a Receita abre sozinha); um formulário por CPF ou CNPJ; limite por IP e por dia.
  O formulário se liga à venda paga pelo e-mail (fila do ERP, card 10310, `ERP_URL` e `ERP_CHAVE`);
  sem venda, aparece "Sem venda" no painel e o envio espera a Ester confirmar o pagamento.
- **Painel baixa o envio** (03/12/2026): PDF com as respostas e as fotos dentro, e zip só das fotos
  (`lib/pasta/pacote.ts`), também para a Ester seguir o trabalho no Claude Cowork.

## Como funciona

1. **Formulário é configuração, não código.** Cada formulário é um registro no banco com uma
   definição em JSON (etapas, campos, regras de exibição, o que é obrigatório). A definição é
   conferida por um esquema (`lib/definicao.ts`). Cada publicação gera uma versão; cada resposta
   guarda a versão em que foi respondida, para resposta antiga continuar legível.
2. **Uma tela só desenha qualquer formulário** (`components/Formulario.tsx`). Campos especiais
   viram tipos: CNPJ com Receita Federal, aparelho da Anvisa, foto, assinatura, "Não tenho essa
   informação".
3. **A marca é uma só: TreinaVISA** (decisão da Ester em 03/12/2026), com os dois azuis
   (#244A9B e #0B1F3A). O que muda é a consultora que assina, só na aparência, em cima da marca:
   "Ester Caiafa, consultora sanitária" (saúde e o resto) ou "Ana Roberta, consultora sanitária"
   (alimentos). A consultora é um cadastro e pode ter uma cor de destaque.
4. **Uma tabela de respostas para todos.** Resposta parcial ou enviada, dados, arquivos, origem
   (UTM, campos ocultos), última etapa vista. Alimenta um painel só, com filtro por formulário,
   consultora e cliente, abandono por pergunta e exportação.
5. **O que falta trava o envio, e a pendência é de quem responde.** Mesma regra do PV-037: campo
   obrigatório vazio trava; onde a pessoa pode não saber, ela marca "Não tenho essa informação" e o
   envio passa com aviso para a equipe.

## Ligações com os outros produtos

Mesmo padrão que o ERP já usa com o PastaVISA (card 10310 do ERP): rotas `/api/integracao/*`, chave
por sistema em `Authorization: Bearer`, só de servidor para servidor, cada chave com o que pode fazer.

| Sistema | Entra (manda para cá) | Sai (busca daqui ou recebe) |
|---|---|---|
| ERP (adm.treinavisa.com.br) | Venda paga gera convite: `POST /api/integracao/convites` com formulário, nome, e-mail, id da venda e dados para pré-preencher. | `GET /api/integracao/respostas?formulario=&desde=` e aviso (webhook) a cada envio, para a resposta entrar no cadastro da cliente. |
| PastaVISA | Convite da pasta personalizada, quando a Ester aprova a venda (hoje é o PV-044). | Resposta enviada com arquivos, para o planejamento. Substitui o formulário que está dentro do PastaVISA. |
| InspecVISA | Convite de triagem depois da compra da vistoria. | Resposta da triagem para montar o roteiro. A busca de aparelho na Anvisa usa a função `anvisa_buscar_aparelho` do InspecVISA, como no PV-037. |
| Cakto e Hotmart | Não direto: chegam pelo ERP, que já recebe as duas. | — |

Os eventos de saída ficam numa fila (`Evento`): se o outro sistema estiver fora do ar, o envio tenta
de novo, e nada se perde.

## Fases

1. **Base (feita em 03/12):** projeto, banco, definição de formulário, tela que desenha qualquer
   formulário, link com token, salvamento automático com versão, pendências, consultora, e um primeiro
   formulário de exemplo (pesquisa de satisfação).
2. **Convites e integrações:** chaves por sistema, `POST /api/integracao/convites`,
   `GET /api/integracao/respostas`, fila de eventos com webhook. Ligar ao ERP primeiro.
3. **Painel da equipe:** login, lista de respostas, filtro, exportação, abandono por pergunta.
4. **Campos especiais e arquivos:** foto (Storage), assinatura, CNPJ com Receita, aparelho Anvisa,
   pré-preenchimento por link, UTM e Pixel.
5. **Migrar a pasta personalizada** do PastaVISA para cá. Feito em 03/12, local: tela da cliente,
   painel (lista, criar link, respostas por etapa, arquivos, CPF da etiqueta, liberar, link novo,
   trocar CPF) e fila para o PastaVISA, como formulário especial. Falta publicar, ligar a entrega e
   o aviso de produção do PastaVISA (`travadaEm`). Virar definição JSON fica para quando o motor
   tiver os campos especiais.
6. **Triagens da vistoria e da consultoria, formulários da Ana Roberta, NPS automático** depois da entrega,
   lembrete de formulário parado.

## Registro no ERP pelo n8n (11/12/2026)

O forms.app sai e o adaptador dele no n8n foi desligado (Michel, 11/12/2026). Todo envio (triagens,
pasta, pesquisas) entra na fila também com o destino `n8n-formularios` (`lib/n8n.ts`) e vai ao fluxo
"Treinavisa · Marketing · Formulários dos sites", que confere o contrato e registra no ERP, como nas
páginas de diagnóstico. Vão o nome do formulário (`fichavisa-<slug>`), nome, e-mail, telefone,
produto, id da venda, como o convite chegou, UTM e o link do envio no painel. As respostas, o CPF, o
RG e os arquivos não vão. O `evento_id` é `fichavisa-<id do evento>`: a mesma entrega repetida não
duplica, e um envio novo da mesma resposta (depois de liberada para corrigir) vira outro registro. A
pasta vai ao n8n sem esperar a venda. Liga com `N8N_FORMULARIOS_URL` e `N8N_FORMULARIOS_SEGREDO`.

## O que depende da Ester

- Repositório: criado público em 03/12/2026 a pedido da Ester ("para não gastar com as horas");
  fica privado quando terminar. Por ser público, nada de chave, dado de cliente ou documento interno.
- Publicar (decidido em 03/12, ainda não feito): projeto na Vercel do Michel,
  `formularios.treinavisa.com.br`, schema `formularios` no Supabase do PastaVISA, variáveis
  `FORMULARIOS_SEGREDO`, `PASTAVISA_URL` e `PASTAVISA_INTEGRACAO_CHAVE`.
- Chave do ERP para o link fixo: a conta `formularios@servico.treinavisa.com.br` já existe no ERP;
  falta a Ester gerar a chave e colar `ERP_URL` e `ERP_CHAVE` na Vercel.
- Se a Ana Roberta terá uma cor de destaque (só estética) e foto.
- As perguntas de cada triagem.

## Pesquisa de 03/12/2026 (resumo)

Recursos que mais valem, em ordem: modelos e blocos reaproveitáveis; painel único; lógica condicional
e cálculo; origem do lead (UTM, Pixel) e pré-preenchimento; e-mail na hora; abandono por pergunta;
NPS automático; tema e domínio; validação brasileira (CPF, CNPJ, CEP, telefone); webhooks.
Depois: versões, prazo de retenção (LGPD), antispam, PDF da resposta. Pagamento não: a venda é na
Cakto e na Hotmart.

Código de terceiros: só bibliotecas pequenas de licença MIT. Formbricks, HeyForm e OpnForm são AGPL
(obrigariam abrir o código do app inteiro) e servem só de referência. SurveyJS é MIT, mas o editor
visual é pago (a partir de US$ 559 por desenvolvedor) e o visual não é o nosso.
