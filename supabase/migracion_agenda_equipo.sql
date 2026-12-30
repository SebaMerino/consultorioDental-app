-- ==========================================================
-- EQUIPO, ETAPA 3: AGENDA POR ODONTÓLOGA
-- ----------------------------------------------------------
-- Ejecutar UNA vez en el SQL Editor de Supabase, DESPUÉS de
-- migracion_equipo.sql y migracion_secretaria.sql. Es segura de
-- correr más de una vez.
--
-- Qué hace:
--   * Cada turno puede indicar con qué odontóloga es (columna nueva
--     turnos.profesional_id). Los turnos viejos quedan "sin asignar"
--     y se ven igual que siempre.
--   * La agenda puede leer los días y horarios de atención de cada
--     odontóloga de la clínica (función equipo_agenda()). Cada una
--     los sigue cargando en su propia Configuración.
--   * Días bloqueados de toda la clínica (feriados, cierre): columna
--     nueva consultorios.bloqueados, que edita la administradora.
--     Los días bloqueados de cada persona siguen siendo suyos
--     (vacaciones, congresos).
--
-- NO modifica ni borra datos existentes.
-- ==========================================================

begin;

-- ---------- Con quién es cada turno ----------
alter table public.turnos
  add column if not exists profesional_id uuid references auth.users(id) on delete set null;

create index if not exists turnos_profesional_idx on public.turnos (profesional_id);

-- Sólo se puede asignar un turno a una odontóloga (o administradora)
-- activa de la misma clínica. Si después la dan de baja, sus turnos
-- viejos se pueden seguir editando sin cambiarles la profesional.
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
      and m.rol in ('admin', 'odontologa')
      and m.consultorio_id = public.mi_consultorio()
  ) then
    raise exception 'La profesional elegida no forma parte de la clínica';
  end if;
  return new;
end;
$$;

drop trigger if exists turnos_validar_profesional on public.turnos;
create trigger turnos_validar_profesional
  before insert or update on public.turnos
  for each row execute function public.validar_profesional_turno();

-- ---------- Días bloqueados de toda la clínica ----------
alter table public.consultorios
  add column if not exists bloqueados jsonb not null default '[]'::jsonb;

-- La regla consultorios_update_admin ya limita el cambio a la administradora.
grant update (bloqueados) on public.consultorios to authenticated;

-- ---------- Horarios de las odontólogas, para la agenda ----------
-- Devuelve, para cada odontóloga y administradora de MI clínica
-- (también las dadas de baja, para mostrar su nombre en turnos viejos):
-- user_id, nombre, rol, activo, dias, desde, hasta y sus días bloqueados.
-- No devuelve nada más de la configuración (ni plantillas ni matrícula).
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
as $$ select 3 $$;

revoke all on function public.version_equipo() from public;
grant execute on function public.version_equipo() to anon, authenticated;

commit;
