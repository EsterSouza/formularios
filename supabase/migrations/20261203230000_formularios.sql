-- App Formulários: schema próprio no Supabase do PastaVISA (decisão da Ester, 03/12/2026).
-- Gerado de prisma/schema.supabase.prisma (prisma migrate diff --from-empty). Só o servidor (Prisma,
-- conexão direta) lê e grava: o schema não é exposto à API e cada tabela tem RLS sem política.

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "formularios";

-- CreateTable
CREATE TABLE "formularios"."Consultora" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "titulo" TEXT NOT NULL DEFAULT 'Consultora sanitária',
    "area" TEXT,
    "destaque" TEXT,
    "fotoUrl" TEXT,

    CONSTRAINT "Consultora_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formularios"."Formulario" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "especial" TEXT,
    "consultoraId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Formulario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formularios"."FormularioVersao" (
    "id" TEXT NOT NULL,
    "formularioId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "definicao" JSONB NOT NULL,
    "publicadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FormularioVersao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formularios"."Convite" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "formularioId" TEXT NOT NULL,
    "origem" TEXT NOT NULL,
    "refExterna" TEXT,
    "nome" TEXT,
    "email" TEXT,
    "preenchido" JSONB,
    "expiraEm" TIMESTAMP(3),
    "revogadoEm" TIMESTAMP(3),
    "produto" TEXT,
    "cpfHash" TEXT,
    "cpfMascara" TEXT,
    "cpfCifrado" TEXT,
    "liberarErros" INTEGER NOT NULL DEFAULT 0,
    "liberarBloqueadoAte" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Convite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formularios"."Resposta" (
    "id" TEXT NOT NULL,
    "formularioId" TEXT NOT NULL,
    "versaoId" TEXT,
    "conviteId" TEXT,
    "estado" TEXT NOT NULL DEFAULT 'parcial',
    "dados" JSONB NOT NULL,
    "versaoDados" INTEGER NOT NULL DEFAULT 0,
    "arquivos" JSONB,
    "versaoArquivos" INTEGER NOT NULL DEFAULT 0,
    "aceiteEm" TIMESTAMP(3),
    "aceiteNome" TEXT,
    "travadaEm" TIMESTAMP(3),
    "etapa" INTEGER NOT NULL DEFAULT 0,
    "origem" JSONB,
    "pendencias" JSONB,
    "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadaEm" TIMESTAMP(3) NOT NULL,
    "enviadaEm" TIMESTAMP(3),

    CONSTRAINT "Resposta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formularios"."Evento" (
    "id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "respostaId" TEXT,
    "destino" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "situacao" TEXT NOT NULL DEFAULT 'pendente',
    "tentativas" INTEGER NOT NULL DEFAULT 0,
    "ultimoErro" TEXT,
    "entregueEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Evento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formularios"."ChaveIntegracao" (
    "id" TEXT NOT NULL,
    "sistema" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "capacidades" JSONB NOT NULL,
    "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revogadaEm" TIMESTAMP(3),

    CONSTRAINT "ChaveIntegracao_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Consultora_slug_key" ON "formularios"."Consultora"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Formulario_slug_key" ON "formularios"."Formulario"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "FormularioVersao_formularioId_numero_key" ON "formularios"."FormularioVersao"("formularioId", "numero");

-- CreateIndex
CREATE UNIQUE INDEX "Convite_tokenHash_key" ON "formularios"."Convite"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "Convite_formularioId_refExterna_key" ON "formularios"."Convite"("formularioId", "refExterna");

-- CreateIndex
CREATE UNIQUE INDEX "Resposta_conviteId_key" ON "formularios"."Resposta"("conviteId");

-- CreateIndex
CREATE INDEX "Evento_situacao_criadoEm_idx" ON "formularios"."Evento"("situacao", "criadoEm");

-- CreateIndex
CREATE UNIQUE INDEX "ChaveIntegracao_sistema_key" ON "formularios"."ChaveIntegracao"("sistema");

-- CreateIndex
CREATE UNIQUE INDEX "ChaveIntegracao_hash_key" ON "formularios"."ChaveIntegracao"("hash");

-- AddForeignKey
ALTER TABLE "formularios"."Formulario" ADD CONSTRAINT "Formulario_consultoraId_fkey" FOREIGN KEY ("consultoraId") REFERENCES "formularios"."Consultora"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formularios"."FormularioVersao" ADD CONSTRAINT "FormularioVersao_formularioId_fkey" FOREIGN KEY ("formularioId") REFERENCES "formularios"."Formulario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formularios"."Convite" ADD CONSTRAINT "Convite_formularioId_fkey" FOREIGN KEY ("formularioId") REFERENCES "formularios"."Formulario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formularios"."Resposta" ADD CONSTRAINT "Resposta_formularioId_fkey" FOREIGN KEY ("formularioId") REFERENCES "formularios"."Formulario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formularios"."Resposta" ADD CONSTRAINT "Resposta_versaoId_fkey" FOREIGN KEY ("versaoId") REFERENCES "formularios"."FormularioVersao"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formularios"."Resposta" ADD CONSTRAINT "Resposta_conviteId_fkey" FOREIGN KEY ("conviteId") REFERENCES "formularios"."Convite"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formularios"."Evento" ADD CONSTRAINT "Evento_respostaId_fkey" FOREIGN KEY ("respostaId") REFERENCES "formularios"."Resposta"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Fechado para a API do Supabase.
revoke all on schema "formularios" from anon, authenticated;
alter table "formularios"."Consultora" enable row level security;
revoke all privileges on table "formularios"."Consultora" from anon, authenticated, service_role;
alter table "formularios"."Formulario" enable row level security;
revoke all privileges on table "formularios"."Formulario" from anon, authenticated, service_role;
alter table "formularios"."FormularioVersao" enable row level security;
revoke all privileges on table "formularios"."FormularioVersao" from anon, authenticated, service_role;
alter table "formularios"."Convite" enable row level security;
revoke all privileges on table "formularios"."Convite" from anon, authenticated, service_role;
alter table "formularios"."Resposta" enable row level security;
revoke all privileges on table "formularios"."Resposta" from anon, authenticated, service_role;
alter table "formularios"."Evento" enable row level security;
revoke all privileges on table "formularios"."Evento" from anon, authenticated, service_role;
alter table "formularios"."ChaveIntegracao" enable row level security;
revoke all privileges on table "formularios"."ChaveIntegracao" from anon, authenticated, service_role;
