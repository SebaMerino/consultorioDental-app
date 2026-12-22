-- Duración de los turnos (en minutos).
-- Ejecutar una sola vez en Supabase: SQL Editor > New query > pegar > Run.
-- Es segura de correr más de una vez. Los turnos existentes quedan en 30 minutos.

alter table public.turnos
  add column if not exists duracion smallint not null default 30;

alter table public.turnos drop constraint if exists turnos_duracion_valida;
alter table public.turnos
  add constraint turnos_duracion_valida check (duracion between 5 and 480);
