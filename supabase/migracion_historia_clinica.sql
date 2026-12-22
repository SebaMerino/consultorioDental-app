-- ==========================================================
-- HISTORIA CLÍNICA INALTERABLE (Ley 26.529, Dto. 1089/2012)
-- ----------------------------------------------------------
-- Ejecutar UNA vez en el SQL Editor de Supabase, después de
-- migracion.sql y migracion_mejoras.sql.
--
-- Qué hace:
--   * Crea public.historia_clinica: cada asiento (tratamiento,
--     cambio de odontograma, anulación) es una fila nueva.
--   * La base fija la fecha/hora (now()), el usuario y el autor:
--     el navegador no puede falsearlos.
--   * Los asientos NO se pueden modificar ni borrar (trigger +
--     permisos + RLS). Un error se corrige con un asiento de
--     anulación que referencia al original y explica el motivo.
--   * Cada asiento guarda un hash SHA-256 encadenado con el
--     anterior de la misma cuenta: si alguien alterara la tabla
--     por fuera de la app, verificar_historia_clinica() lo detecta.
--   * Agrega config.matricula para identificar al profesional.
--
-- No modifica ni borra datos existentes.
-- ==========================================================

begin;

create extension if not exists pgcrypto with schema extensions;

alter table public.config
  add column if not exists matricula text;

create table if not exists public.historia_clinica (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete restrict,
  -- Sin FK a pacientes a propósito: si se borra un paciente, su
  -- historia clínica se conserva (obligación de 10 años).
  paciente_id bigint not null,
  paciente_nombre text not null,
  paciente_dni text,
  tipo text not null check (tipo in ('tratamiento', 'odontograma', 'evolucion', 'anulacion')),
  fecha_atencion date not null default current_date,
  contenido jsonb not null default '{}'::jsonb,
  anula_id bigint references public.historia_clinica(id) on delete restrict,
  autor_id uuid not null,
  autor_nombre text,
  autor_matricula text,
  created_at timestamptz not null default now(),
  hash_anterior text,
  hash text not null
);

create index if not exists historia_clinica_paciente_idx
  on public.historia_clinica (user_id, paciente_id, id);

create unique index if not exists historia_clinica_una_anulacion_idx
  on public.historia_clinica (anula_id)
  where anula_id is not null;

-- ----------------------------------------------------------
-- Hash de un asiento (mismo cálculo al insertar y al verificar)
-- ----------------------------------------------------------
create or replace function public.historia_clinica_calcular_hash(
  p_hash_anterior text,
  p_user_id uuid,
  p_paciente_id bigint,
  p_tipo text,
  p_fecha_atencion date,
  p_contenido jsonb,
  p_anula_id bigint,
  p_autor_id uuid,
  p_created_at timestamptz
)
returns text
language sql
immutable
security definer
set search_path = pg_catalog, extensions
as $$
  select encode(
    extensions.digest(
      concat_ws('|',
        coalesce(p_hash_anterior, ''),
        p_user_id::text,
        p_paciente_id::text,
        p_tipo,
        p_fecha_atencion::text,
        p_contenido::text,
        coalesce(p_anula_id::text, ''),
        p_autor_id::text,
        to_char(p_created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US')
      ),
      'sha256'
    ),
    'hex'
  );
$$;

-- ----------------------------------------------------------
-- Antes de insertar: la base completa usuario, autor, hora y hash
-- ----------------------------------------------------------
create or replace function public.historia_clinica_preparar()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $$
declare
  ultimo_hash text;
begin
  if auth.uid() is null then
    raise exception 'Se requiere un usuario autenticado para registrar en la historia clínica';
  end if;

  new.user_id := auth.uid();
  new.autor_id := auth.uid();
  new.created_at := now();

  if new.tipo = 'anulacion' then
    if new.anula_id is null then
      raise exception 'Una anulación debe indicar el asiento que anula';
    end if;
    if not exists (
      select 1 from public.historia_clinica h
      where h.id = new.anula_id
        and h.user_id = new.user_id
        and h.paciente_id = new.paciente_id
        and h.tipo <> 'anulacion'
    ) then
      raise exception 'El asiento a anular no existe o no corresponde a este paciente';
    end if;
    if coalesce(trim(new.contenido ->> 'motivo'), '') = '' then
      raise exception 'La anulación debe indicar un motivo';
    end if;
  elsif new.anula_id is not null then
    raise exception 'Sólo un asiento de anulación puede referenciar a otro asiento';
  end if;

  -- Serializa los inserts de una misma cuenta para que la cadena
  -- de hashes no se bifurque si dos dispositivos guardan a la vez.
  perform pg_advisory_xact_lock(hashtext('historia_clinica:' || new.user_id::text));

  select h.hash into ultimo_hash
    from public.historia_clinica h
    where h.user_id = new.user_id
    order by h.id desc
    limit 1;

  new.hash_anterior := ultimo_hash;
  new.hash := public.historia_clinica_calcular_hash(
    ultimo_hash, new.user_id, new.paciente_id, new.tipo, new.fecha_atencion,
    new.contenido, new.anula_id, new.autor_id, new.created_at
  );
  return new;
end;
$$;

revoke all on function public.historia_clinica_preparar() from public;

drop trigger if exists historia_clinica_preparar on public.historia_clinica;
create trigger historia_clinica_preparar
  before insert on public.historia_clinica
  for each row execute function public.historia_clinica_preparar();

-- ----------------------------------------------------------
-- Inalterable: ni UPDATE, ni DELETE, ni TRUNCATE
-- ----------------------------------------------------------
create or replace function public.historia_clinica_inalterable()
returns trigger
language plpgsql
as $$
begin
  raise exception 'La historia clínica no se puede modificar ni borrar. Registrá una anulación o un asiento nuevo.';
end;
$$;

drop trigger if exists historia_clinica_sin_cambios on public.historia_clinica;
create trigger historia_clinica_sin_cambios
  before update or delete on public.historia_clinica
  for each row execute function public.historia_clinica_inalterable();

drop trigger if exists historia_clinica_sin_truncate on public.historia_clinica;
create trigger historia_clinica_sin_truncate
  before truncate on public.historia_clinica
  for each statement execute function public.historia_clinica_inalterable();

-- ----------------------------------------------------------
-- Permisos y RLS: cada cuenta sólo lee e inserta lo suyo
-- ----------------------------------------------------------
alter table public.historia_clinica enable row level security;
revoke all on public.historia_clinica from public, anon, authenticated;
grant select, insert on public.historia_clinica to authenticated;

drop policy if exists historia_clinica_select_propios on public.historia_clinica;
create policy historia_clinica_select_propios
  on public.historia_clinica
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists historia_clinica_insert_propios on public.historia_clinica;
create policy historia_clinica_insert_propios
  on public.historia_clinica
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists historia_clinica_owner_guard on public.historia_clinica;
create policy historia_clinica_owner_guard
  on public.historia_clinica
  as restrictive
  for all
  to public
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ----------------------------------------------------------
-- Verificación de integridad de la cadena (de la cuenta actual)
-- Devuelve ok = true si ningún asiento fue alterado, o el id del
-- primer asiento cuya cadena no coincide.
-- ----------------------------------------------------------
create or replace function public.verificar_historia_clinica()
returns table (ok boolean, asientos bigint, primer_error bigint)
language plpgsql
stable
security invoker
set search_path = pg_catalog, public, extensions
as $$
declare
  fila record;
  esperado text;
  previo text := null;
  total bigint := 0;
begin
  for fila in
    select * from public.historia_clinica
    where user_id = auth.uid()
    order by id
  loop
    total := total + 1;
    esperado := public.historia_clinica_calcular_hash(
      previo, fila.user_id, fila.paciente_id, fila.tipo, fila.fecha_atencion,
      fila.contenido, fila.anula_id, fila.autor_id, fila.created_at
    );
    if fila.hash_anterior is distinct from previo or fila.hash <> esperado then
      return query select false, total, fila.id;
      return;
    end if;
    previo := fila.hash;
  end loop;
  return query select true, total, null::bigint;
end;
$$;

revoke all on function public.verificar_historia_clinica() from public, anon;
grant execute on function public.verificar_historia_clinica() to authenticated;

commit;
