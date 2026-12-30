-- ==========================================================
-- EQUIPO: VARIOS USUARIOS POR CLÍNICA (etapa 1)
-- ----------------------------------------------------------
-- Ejecutar UNA vez en el SQL Editor de Supabase, después de todas
-- las migraciones anteriores. Es segura de correr más de una vez.
--
-- Qué hace:
--   * Crea public.consultorios (la clínica) y public.miembros (las
--     personas de cada clínica, con su perfil: administradora u
--     odontóloga; el perfil "secretaria" llega en la etapa 2).
--   * Cada cuenta que ya existe pasa a ser una clínica con una sola
--     administradora: nadie nota ningún cambio.
--   * Los datos (pacientes, turnos, historia clínica, registro de
--     cambios y archivos) pasan a ser visibles para todo el equipo de
--     la clínica, no sólo para quien los cargó.
--   * Las personas se suman con un código de invitación de un solo
--     uso que genera la administradora (vence a los 7 días).
--   * Quien es dado de baja deja de ver los datos, pero todo lo que
--     cargó (incluida su historia clínica) queda en la clínica.
--   * La configuración (nombre, matrícula, horarios, plantillas)
--     sigue siendo de cada persona.
--
-- NO modifica ni borra datos existentes (ni pacientes, ni turnos,
-- ni asientos de la historia clínica).
-- ==========================================================

begin;

-- ---------- Tablas ----------
create table if not exists public.consultorios (
  id uuid primary key default gen_random_uuid(),
  nombre text not null default 'Mi consultorio',
  creado_por uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Una persona pertenece a UNA sola clínica (user_id único). Al darla de
-- baja no se borra la fila: queda activo = false, así lo que cargó
-- sigue perteneciendo a esa clínica.
create table if not exists public.miembros (
  user_id uuid primary key references auth.users(id) on delete cascade,
  consultorio_id uuid not null references public.consultorios(id) on delete cascade,
  rol text not null default 'admin' check (rol in ('admin', 'odontologa', 'secretaria')),
  nombre text,
  email text,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists miembros_consultorio_idx on public.miembros (consultorio_id);

create table if not exists public.invitaciones (
  codigo text primary key,
  consultorio_id uuid not null references public.consultorios(id) on delete cascade,
  rol text not null check (rol in ('admin', 'odontologa', 'secretaria')),
  creada_por uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  vence timestamptz not null default now() + interval '7 days',
  usada_por uuid references auth.users(id) on delete set null,
  usada_en timestamptz
);

-- ---------- Funciones de ayuda (usadas por las reglas de acceso) ----------
-- Clínica de la persona conectada (null si fue dada de baja).
create or replace function public.mi_consultorio()
returns uuid
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select m.consultorio_id from public.miembros m
  where m.user_id = auth.uid() and m.activo
$$;

-- Perfil de la persona conectada (null si fue dada de baja).
create or replace function public.mi_rol()
returns text
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select m.rol from public.miembros m
  where m.user_id = auth.uid() and m.activo
$$;

-- Todas las cuentas de mi clínica, incluidas las dadas de baja (lo que
-- cargaron sigue siendo de la clínica). Vacío si no tengo clínica.
create or replace function public.usuarios_de_mi_consultorio()
returns setof uuid
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select m.user_id from public.miembros m
  where m.consultorio_id = public.mi_consultorio()
$$;

-- anon también puede ejecutarlas (sin sesión devuelven vacío): así las
-- reglas "para todos" de abajo no fallan con un error de permisos.
revoke all on function public.mi_consultorio() from public;
revoke all on function public.mi_rol() from public;
revoke all on function public.usuarios_de_mi_consultorio() from public;
grant execute on function public.mi_consultorio() to anon, authenticated;
grant execute on function public.mi_rol() to anon, authenticated;
grant execute on function public.usuarios_de_mi_consultorio() to anon, authenticated;

-- ---------- Cada cuenta existente = una clínica con una administradora ----------
do $$
declare
  u record;
  nuevo uuid;
  nombre_prof text;
begin
  for u in
    select au.id, au.email, au.raw_user_meta_data
    from auth.users au
    where not exists (select 1 from public.miembros m where m.user_id = au.id)
  loop
    select nullif(trim(c.dra), '') into nombre_prof from public.config c where c.user_id = u.id;
    nombre_prof := coalesce(nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''), nombre_prof, u.email);
    insert into public.consultorios (nombre, creado_por)
      values ('Consultorio ' || coalesce(nombre_prof, ''), u.id)
      returning id into nuevo;
    insert into public.miembros (user_id, consultorio_id, rol, nombre, email)
      values (u.id, nuevo, 'admin', nombre_prof, u.email);
  end loop;
end;
$$;

-- Lo mismo para cada cuenta nueva que se cree de acá en adelante.
create or replace function public.crear_consultorio_usuario()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  nuevo uuid;
  nombre_prof text;
begin
  if exists (select 1 from public.miembros m where m.user_id = new.id) then
    return new;
  end if;
  nombre_prof := coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), new.email);
  insert into public.consultorios (nombre, creado_por)
    values ('Consultorio ' || coalesce(nombre_prof, ''), new.id)
    returning id into nuevo;
  insert into public.miembros (user_id, consultorio_id, rol, nombre, email)
    values (new.id, nuevo, 'admin', nombre_prof, new.email);
  return new;
end;
$$;

revoke all on function public.crear_consultorio_usuario() from public;

drop trigger if exists on_auth_user_created_consultorio on auth.users;
create trigger on_auth_user_created_consultorio
  after insert on auth.users
  for each row execute function public.crear_consultorio_usuario();

-- Cuando alguien cambia su nombre en Configuración, se actualiza en el equipo.
create or replace function public.sincronizar_nombre_miembro()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.dra is distinct from old.dra and nullif(trim(new.dra), '') is not null then
    update public.miembros set nombre = trim(new.dra) where user_id = new.user_id;
  end if;
  return new;
end;
$$;

revoke all on function public.sincronizar_nombre_miembro() from public;

drop trigger if exists config_sincronizar_nombre on public.config;
create trigger config_sincronizar_nombre
  after update on public.config
  for each row execute function public.sincronizar_nombre_miembro();

-- ---------- Reglas de acceso de las tablas nuevas ----------
alter table public.consultorios enable row level security;
alter table public.miembros enable row level security;
alter table public.invitaciones enable row level security;

revoke all on public.consultorios from public, anon, authenticated;
revoke all on public.miembros from public, anon, authenticated;
revoke all on public.invitaciones from public, anon, authenticated;
grant select on public.consultorios to authenticated;
grant update (nombre) on public.consultorios to authenticated;
grant select on public.miembros to authenticated;
grant select, delete on public.invitaciones to authenticated;

drop policy if exists consultorios_select on public.consultorios;
create policy consultorios_select on public.consultorios
  for select to authenticated
  using (id = (select public.mi_consultorio()));

drop policy if exists consultorios_update_admin on public.consultorios;
create policy consultorios_update_admin on public.consultorios
  for update to authenticated
  using (id = (select public.mi_consultorio()) and (select public.mi_rol()) = 'admin')
  with check (id = (select public.mi_consultorio()) and (select public.mi_rol()) = 'admin');

-- Cada persona ve a su equipo (y su propia fila aunque esté de baja,
-- para que la app le pueda avisar).
drop policy if exists miembros_select on public.miembros;
create policy miembros_select on public.miembros
  for select to authenticated
  using (consultorio_id = (select public.mi_consultorio()) or user_id = (select auth.uid()));

drop policy if exists invitaciones_select_admin on public.invitaciones;
create policy invitaciones_select_admin on public.invitaciones
  for select to authenticated
  using (consultorio_id = (select public.mi_consultorio()) and (select public.mi_rol()) = 'admin');

drop policy if exists invitaciones_delete_admin on public.invitaciones;
create policy invitaciones_delete_admin on public.invitaciones
  for delete to authenticated
  using (consultorio_id = (select public.mi_consultorio()) and (select public.mi_rol()) = 'admin' and usada_por is null);

-- ---------- Pacientes y turnos: visibles para toda la clínica ----------
-- Se reemplazan TODAS las reglas anteriores de estas dos tablas (las
-- de migracion_mejoras.sql y cualquiera creada a mano en el panel).
do $$
declare
  p record;
begin
  for p in
    select policyname, tablename from pg_policies
    where schemaname = 'public' and tablename in ('pacientes', 'turnos')
  loop
    execute format('drop policy if exists %I on public.%I', p.policyname, p.tablename);
  end loop;
end;
$$;

create policy clinica_pacientes_access on public.pacientes
  as permissive for all to authenticated
  using (user_id in (select public.usuarios_de_mi_consultorio()))
  with check (user_id in (select public.usuarios_de_mi_consultorio()) and (select public.mi_consultorio()) is not null);

create policy clinica_pacientes_guard on public.pacientes
  as restrictive for all to public
  using (user_id in (select public.usuarios_de_mi_consultorio()))
  with check (user_id in (select public.usuarios_de_mi_consultorio()) and (select public.mi_consultorio()) is not null);

create policy clinica_turnos_access on public.turnos
  as permissive for all to authenticated
  using (user_id in (select public.usuarios_de_mi_consultorio()))
  with check (user_id in (select public.usuarios_de_mi_consultorio()) and (select public.mi_consultorio()) is not null);

create policy clinica_turnos_guard on public.turnos
  as restrictive for all to public
  using (user_id in (select public.usuarios_de_mi_consultorio()))
  with check (user_id in (select public.usuarios_de_mi_consultorio()) and (select public.mi_consultorio()) is not null);

-- Al editar un paciente o turno que cargó otra persona del equipo, la
-- fila sigue siendo de quien la cargó (la app manda su propio user_id).
create or replace function public.conservar_duenio()
returns trigger
language plpgsql
as $$
begin
  new.user_id := old.user_id;
  return new;
end;
$$;

drop trigger if exists pacientes_conservar_duenio on public.pacientes;
create trigger pacientes_conservar_duenio
  before update on public.pacientes
  for each row execute function public.conservar_duenio();

drop trigger if exists turnos_conservar_duenio on public.turnos;
create trigger turnos_conservar_duenio
  before update on public.turnos
  for each row execute function public.conservar_duenio();

-- ---------- Registro de cambios: visible para toda la clínica ----------
drop policy if exists auditoria_cambios_select_propios on public.auditoria_cambios;
drop policy if exists auditoria_cambios_select_clinica on public.auditoria_cambios;
create policy auditoria_cambios_select_clinica on public.auditoria_cambios
  for select to authenticated
  using (user_id in (select public.usuarios_de_mi_consultorio()));

-- ---------- Historia clínica: la lee toda la clínica ----------
-- Cada asiento sigue siendo de quien lo escribió (user_id = autor):
-- la cadena de hashes de cada profesional no cambia, y sólo quien
-- escribió un asiento puede anularlo (eso ya lo controla el trigger).
drop policy if exists historia_clinica_select_propios on public.historia_clinica;
drop policy if exists historia_clinica_select_clinica on public.historia_clinica;
create policy historia_clinica_select_clinica on public.historia_clinica
  for select to authenticated
  using (user_id in (select public.usuarios_de_mi_consultorio()));

drop policy if exists historia_clinica_insert_propios on public.historia_clinica;
create policy historia_clinica_insert_propios on public.historia_clinica
  for insert to authenticated
  with check ((select auth.uid()) = user_id and (select public.mi_consultorio()) is not null);

drop policy if exists historia_clinica_owner_guard on public.historia_clinica;
create policy historia_clinica_owner_guard on public.historia_clinica
  as restrictive for all to public
  using (user_id in (select public.usuarios_de_mi_consultorio()))
  with check ((select auth.uid()) = user_id);

-- Verificación: ahora revisa la cadena de cada profesional de la clínica.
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
  usuario_actual uuid := null;
  total bigint := 0;
begin
  for fila in
    select * from public.historia_clinica
    where user_id in (select public.usuarios_de_mi_consultorio())
    order by user_id, id
  loop
    if usuario_actual is distinct from fila.user_id then
      usuario_actual := fila.user_id;
      previo := null;
    end if;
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

-- ---------- Archivos: cada una sube a su carpeta, toda la clínica los lee ----------
drop policy if exists adjuntos_select_propios on storage.objects;
drop policy if exists adjuntos_select_clinica on storage.objects;
create policy adjuntos_select_clinica on storage.objects
  for select to authenticated
  using (
    bucket_id = 'adjuntos'
    and (storage.foldername(name))[1] in (select u::text from public.usuarios_de_mi_consultorio() u)
  );

drop policy if exists adjuntos_insert_propios on storage.objects;
create policy adjuntos_insert_propios on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'adjuntos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.mi_consultorio()) is not null
  );

-- ---------- Acciones del equipo (las usa la pantalla "Equipo") ----------

-- Genera un código de invitación (sólo la administradora).
create or replace function public.crear_invitacion(p_rol text)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $$
declare
  letras constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea;
  nuevo text;
  i int;
begin
  if public.mi_rol() is distinct from 'admin' then
    raise exception 'Sólo la administradora puede invitar personas al equipo';
  end if;
  if p_rol not in ('admin', 'odontologa') then
    raise exception 'Ese perfil todavía no está disponible';
  end if;
  if (select count(*) from public.invitaciones
      where consultorio_id = public.mi_consultorio() and usada_por is null and vence > now()) >= 10 then
    raise exception 'Hay demasiados códigos sin usar. Cancelá alguno antes de crear otro';
  end if;
  loop
    bytes := extensions.gen_random_bytes(8);
    nuevo := '';
    for i in 0..7 loop
      nuevo := nuevo || substr(letras, (get_byte(bytes, i) % length(letras)) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.invitaciones where codigo = nuevo);
  end loop;
  insert into public.invitaciones (codigo, consultorio_id, rol, creada_por)
    values (nuevo, public.mi_consultorio(), p_rol, auth.uid());
  return nuevo;
end;
$$;

-- Sumarse a una clínica con un código. Sólo se puede si la cuenta
-- todavía no cargó pacientes, turnos ni historia clínica (sino esos
-- datos pasarían a la otra clínica) y si está sola en su consultorio.
create or replace function public.unirse_con_codigo(p_codigo text)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  inv record;
  yo record;
  tengo_membresia boolean;
  codigo_limpio text := upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if auth.uid() is null then
    raise exception 'Iniciá sesión para usar el código';
  end if;

  select * into inv from public.invitaciones where codigo = codigo_limpio for update;
  if not found or inv.usada_por is not null or inv.vence < now() then
    raise exception 'El código no es válido o ya venció. Pedile uno nuevo a la administradora';
  end if;

  select * into yo from public.miembros where user_id = auth.uid() for update;
  tengo_membresia := found;
  if tengo_membresia and yo.consultorio_id = inv.consultorio_id and yo.activo then
    raise exception 'Ya formás parte de esta clínica';
  end if;
  -- Alguien que había sido dado de baja y vuelve a la MISMA clínica:
  -- se reactiva (lo que había cargado ya era de esta clínica).
  if tengo_membresia and yo.consultorio_id = inv.consultorio_id then
    update public.miembros set activo = true, rol = inv.rol where user_id = auth.uid();
    update public.invitaciones set usada_por = auth.uid(), usada_en = now() where codigo = codigo_limpio;
    return (select nombre from public.consultorios where id = inv.consultorio_id);
  end if;
  if tengo_membresia and yo.activo and exists (
    select 1 from public.miembros m
    where m.consultorio_id = yo.consultorio_id and m.user_id <> auth.uid()
  ) then
    raise exception 'Tu cuenta ya pertenece a otro equipo. Para sumarte a esta clínica usá otra cuenta';
  end if;
  if exists (select 1 from public.pacientes where user_id = auth.uid())
     or exists (select 1 from public.turnos where user_id = auth.uid())
     or exists (select 1 from public.historia_clinica where user_id = auth.uid()) then
    raise exception 'Tu cuenta ya tiene pacientes o turnos cargados. Para sumarte a esta clínica usá otra cuenta';
  end if;

  if tengo_membresia then
    delete from public.miembros where user_id = auth.uid();
    -- Su consultorio de una sola persona queda vacío: se borra.
    delete from public.consultorios c
      where c.id = yo.consultorio_id
        and not exists (select 1 from public.miembros m where m.consultorio_id = c.id);
  end if;

  insert into public.miembros (user_id, consultorio_id, rol, nombre, email)
    select auth.uid(), inv.consultorio_id, inv.rol,
           coalesce(nullif(trim(au.raw_user_meta_data ->> 'full_name'), ''), au.email),
           au.email
    from auth.users au
    where au.id = auth.uid();

  update public.invitaciones set usada_por = auth.uid(), usada_en = now() where codigo = codigo_limpio;
  return (select nombre from public.consultorios where id = inv.consultorio_id);
end;
$$;

-- Dar de baja a una persona (sólo la administradora, nunca a sí misma).
create or replace function public.quitar_miembro(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if public.mi_rol() is distinct from 'admin' then
    raise exception 'Sólo la administradora puede dar de baja personas';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'No podés darte de baja a vos misma';
  end if;
  update public.miembros set activo = false
    where user_id = p_user_id and consultorio_id = public.mi_consultorio();
  if not found then
    raise exception 'Esa persona no forma parte de tu clínica';
  end if;
end;
$$;

-- Cambiar el perfil de una persona (sólo la administradora). Siempre
-- tiene que quedar al menos una administradora activa.
create or replace function public.cambiar_rol_miembro(p_user_id uuid, p_rol text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if public.mi_rol() is distinct from 'admin' then
    raise exception 'Sólo la administradora puede cambiar perfiles';
  end if;
  if p_rol not in ('admin', 'odontologa') then
    raise exception 'Ese perfil todavía no está disponible';
  end if;
  update public.miembros set rol = p_rol
    where user_id = p_user_id and consultorio_id = public.mi_consultorio() and activo;
  if not found then
    raise exception 'Esa persona no forma parte de tu clínica';
  end if;
  if not exists (
    select 1 from public.miembros
    where consultorio_id = public.mi_consultorio() and activo and rol = 'admin'
  ) then
    raise exception 'La clínica tiene que tener al menos una administradora';
  end if;
end;
$$;

revoke all on function public.crear_invitacion(text) from public, anon;
revoke all on function public.unirse_con_codigo(text) from public, anon;
revoke all on function public.quitar_miembro(uuid) from public, anon;
revoke all on function public.cambiar_rol_miembro(uuid, text) from public, anon;
grant execute on function public.crear_invitacion(text) to authenticated;
grant execute on function public.unirse_con_codigo(text) to authenticated;
grant execute on function public.quitar_miembro(uuid) to authenticated;
grant execute on function public.cambiar_rol_miembro(uuid, text) to authenticated;

commit;
