-- Rastreio do link (03/12/2026): quando a cliente abriu pela primeira vez e o acesso mais recente.
ALTER TABLE "formularios"."Convite" ADD COLUMN "abertoEm" TIMESTAMP(3);
ALTER TABLE "formularios"."Convite" ADD COLUMN "ultimoAcessoEm" TIMESTAMP(3);
