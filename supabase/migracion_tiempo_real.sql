-- ==========================================================
-- ACTUALIZACIÓN AL INSTANTE ENTRE PERSONAS (TIEMPO REAL)
-- ----------------------------------------------------------
-- Ejecutar UNA vez en el SQL Editor de Supabase. Es segura de correr
-- más de una vez.
--
-- Qué hace:
--   * Activa el "tiempo real" de Supabase para turnos, pacientes e
--     historia clínica: cuando alguien de la clínica da un turno o
--     carga algo, a las demás personas les aparece al instante.
--   * Cada persona sólo recibe avisos de lo que ya puede ver (las
--     mismas reglas de acceso de siempre: la secretaria no recibe
--     datos clínicos).
--
-- Sin esta migración la app igual se actualiza sola, pero más lento:
-- al volver a la app y cada 3 minutos.
--
-- NO modifica ni borra datos.
-- ==========================================================

do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach t in array array['turnos', 'pacientes', 'historia_clinica'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;
