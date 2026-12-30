-- ==========================================================
-- EQUIPO: "ATIENDO PACIENTES: SÍ / NO"
-- ----------------------------------------------------------
-- Ejecutar UNA vez en el SQL Editor de Supabase, DESPUÉS de
-- migracion_agenda_equipo.sql. Es segura de correr más de una vez.
--
-- Qué hace:
--   * Una persona con perfil Administración puede indicar que no
--     atiende pacientes (por ejemplo, la dueña de la clínica que sólo
--     administra). Así no aparece en la agenda ni se le pueden asignar
--     turnos nuevos.
--   * Los Profesionales siempre atienden y Recepción nunca: para ellos
--     no cambia nada.
--   * Por defecto todas las personas atienden, como hasta ahora.
--
-- Sin esta migración la app funciona igual que antes (la opción no
-- aparece).
--
-- NO modifica ni borra datos existentes.
-- ==========================================================

begin;

alter table public.miembros
  add column if not exists atiende boolean not null default true;

-- Cada persona de Administración cambia sólo lo suyo.
create or replace function public.cambiar_atiendo(p_atiende boolean)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  yo public.miembros;
begin
  select * into yo from public.miembros where user_id = auth.uid() and activo;
  if yo.user_id is null then
    raise exception 'No formás parte de ninguna clínica';
  end if;
  if yo.rol <> 'admin' then
    raise exception 'Sólo Administración puede elegir si atiende pacientes';
  end if;
  if not coalesce(p_atiende, true) and not exists (
    select 1 from public.miembros m
    where m.consultorio_id = yo.consultorio_id
      and m.user_id <> yo.user_id
      and m.activo
      and (m.rol = 'odontologa' or (m.rol = 'admin' and m.atiende))
  ) then
    raise exception 'Tiene que haber al menos un profesional que atienda pacientes en la clínica';
  end if;
  update public.miembros set atiende = coalesce(p_atiende, true) where user_id = yo.user_id;
end;
$$;

revoke all on function public.cambiar_atiendo(boolean) from public, anon;
grant execute on function public.cambiar_atiendo(boolean) to authenticated;

-- Los turnos nuevos sólo se pueden asignar a quien atiende.
create or replace function public.validar_profesional_turno()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.profesional_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.profesional_id is not distinct from old.profesional_id then
    return new;
  end if;
  if not exists (
    select 1 from public.miembros m
    where m.user_id = new.profesional_id
      and m.activo
      and (m.rol = 'odontologa' or (m.rol = 'admin' and m.atiende))
      and m.consultorio_id = public.mi_consultorio()
  ) then
    raise exception 'El profesional elegido no atiende pacientes en la clínica';
  end if;
  return new;
end;
$$;

-- La agenda recibe también si cada persona atiende.
create or replace function public.equipo_agenda()
returns setof jsonb
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select jsonb_build_object(
    'user_id', m.user_id,
    'nombre', coalesce(nullif(trim(m.nombre), ''), nullif(trim(c.dra), ''), m.email),
    'rol', m.rol,
    'activo', m.activo,
    'atiende', (m.rol = 'odontologa' or m.atiende),
    'dias', coalesce(c.dias, '[1,2,3,4,5]'::jsonb),
    'desde', coalesce(c.desde, '09:00'),
    'hasta', coalesce(c.hasta, '18:00'),
    'bloqueados', coalesce(c.bloqueados, '[]'::jsonb)
  )
  from public.miembros m
  left join public.config c on c.user_id = m.user_id
  where m.consultorio_id = public.mi_consultorio()
    and m.rol in ('admin', 'odontologa')
  order by m.created_at
$$;

revoke all on function public.equipo_agenda() from public;
grant execute on function public.equipo_agenda() to authenticated;

-- La app pregunta esto para saber qué etapas están aplicadas.
create or replace function public.version_equipo()
returns integer
language sql
immutable
as $$ select 4 $$;

revoke all on function public.version_equipo() from public;
grant execute on function public.version_equipo() to anon, authenticated;

commit;
