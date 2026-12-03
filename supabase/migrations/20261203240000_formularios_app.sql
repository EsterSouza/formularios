-- Acesso próprio do app Formulários (aplicado em 03/12/2026, com OK da Ester).
-- A senha do usuário postgres do PastaVISA não é obtível, e trocá-la derrubaria a produção.
-- Este papel só enxerga o schema formularios; a senha é definida pela Ester no SQL Editor
-- (scripts/segredos-producao.mjs monta o comando e a DATABASE_URL).
create role formularios_app login noinherit;
grant usage on schema formularios to formularios_app;
grant select, insert, update, delete on all tables in schema formularios to formularios_app;
alter default privileges for role postgres in schema formularios
  grant select, insert, update, delete on tables to formularios_app;
-- RLS continua ligado; a política vale só para este papel.
create policy formularios_app_tudo on formularios."Consultora" for all to formularios_app using (true) with check (true);
create policy formularios_app_tudo on formularios."Formulario" for all to formularios_app using (true) with check (true);
create policy formularios_app_tudo on formularios."FormularioVersao" for all to formularios_app using (true) with check (true);
create policy formularios_app_tudo on formularios."Convite" for all to formularios_app using (true) with check (true);
create policy formularios_app_tudo on formularios."Resposta" for all to formularios_app using (true) with check (true);
create policy formularios_app_tudo on formularios."Evento" for all to formularios_app using (true) with check (true);
create policy formularios_app_tudo on formularios."ChaveIntegracao" for all to formularios_app using (true) with check (true);
