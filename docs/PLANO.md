# Formulários: a plataforma própria de formulários

Decisão da Ester em 03/12/2026: um projeto separado, "o nosso forms.app", que centraliza todos os
formulários que vão para clientes e leads, com ligação com o ERP, o PastaVISA e o InspecVISA.

## O que entra

- Pasta Sanitária Personalizada (hoje no PastaVISA como PV-037; vira o primeiro modelo grande).
- Triagem depois da compra da vistoria.
- Triagem depois da compra da Consultoria 360.
- Formulários da Ana Roberta (pasta personalizada de alimentos, triagem da vistoria e da consultoria),
  assinados por ela, dentro da marca TreinaVISA.
- Marketing: captação de lead, com origem do anúncio.
- Pesquisa de satisfação, NPS, feedback e avaliação.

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
5. **Migrar a pasta personalizada** do PastaVISA para cá, como definição. O PastaVISA passa a só
   receber a resposta.
6. **Triagens da vistoria e da consultoria, formulários da Ana Roberta, NPS automático** depois da entrega,
   lembrete de formulário parado.

## O que depende da Ester

- Repositório: criado público em 03/12/2026 a pedido da Ester ("para não gastar com as horas");
  fica privado quando terminar. Por ser público, nada de chave, dado de cliente ou documento interno.
- Projeto na Vercel (conta do Michel?) e o endereço
  (ex.: formularios.treinavisa.com.br).
- Banco de produção: um projeto Supabase novo (custo mensal) ou um esquema separado num que já existe.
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
