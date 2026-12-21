-- BigBan no usa la Data API de Supabase: todo pasa por nuestro backend, que entra
-- como `postgres`. Supabase da por defecto acceso a las tablas de `public` a los
-- roles `anon` y `authenticated` (los de su API automática). Esto se los quita,
-- también para las tablas que creen migraciones futuras.
-- Ejecutar una vez en el SQL Editor de Supabase (o con psql) tras crear el proyecto.

revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated;

alter default privileges for role postgres in schema public revoke all on tables    from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;

revoke usage on schema public from anon, authenticated;
