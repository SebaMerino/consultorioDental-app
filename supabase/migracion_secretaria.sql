-- ==========================================================
-- EQUIPO, ETAPA 2: PERFIL SECRETARIA
-- ----------------------------------------------------------
-- Ejecutar UNA vez en el SQL Editor de Supabase, DESPUÉS de
-- migracion_equipo.sql. Es segura de correr más de una vez.
--
-- Qué hace:
--   * Habilita invitar personas con perfil "secretaria".
--   * La secretaria NO puede leer (ni por la app ni con herramientas
--     técnicas) la tabla de pacientes completa, la historia clínica,
--     los archivos ni el registro de cambios.
--   * Para trabajar usa dos funciones "de mostrador":
--       pacientes_recepcion()       -> sólo datos de contacto, obra
--                                      social, ausencias, pagos y un
--                                      aviso de si tiene observaciones.
--       guardar_paciente_recepcion  -> crea o edita sólo esos campos.
--   * Turnos: la secretaria los ve y los maneja igual que todas.
--   * Para la administradora y las odontólogas no cambia nada.
--
-- NO mueve, copia, modifica ni borra datos existentes.
-- ==========================================================

begin;

-- ---------- ¿La persona conectada es personal clínico? ----------
create or replace function public.es_personal_clinico()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select coalesce(public.mi_rol() in ('admin', 'odontologa'), false)
$$;

revoke all on function public.es_personal_clinico() from public;
grant execute on function public.es_personal_clinico() to anon, authenticated;

-- La app pregunta esto para saber si ya puede ofrecer el perfil secretaria.
create or replace function public.version_equipo()
returns integer
language sql
immutable
as $$ select 2 $$;

revoke all on function public.version_equipo() from public;
grant execute on function public.version_equipo() to anon, authenticated;

-- ---------- Pacientes: la tabla completa, sólo para personal clínico ----------
drop policy if exists clinica_pacientes_access on public.pacientes;
create policy clinica_pacientes_access on public.pacientes
  as permissive for all to authenticated
  using (user_id in (select public.usuarios_de_mi_consultorio()) and (select public.es_personal_clinico()))
  with check (user_id in (select public.usuarios_de_mi_consultorio()) and (select public.es_personal_clinico()));

drop policy if exists clinica_pacientes_guard on public.pacientes;
create policy clinica_pacientes_guard on public.pacientes
  as restrictive for all to public
  using (user_id in (select public.usuarios_de_mi_consultorio()) and (select public.es_personal_clinico()))
  with check (user_id in (select public.usuarios_de_mi_consultorio()) and (select public.es_personal_clinico()));

-- ---------- Historia clínica: sólo personal clínico ----------
drop policy if exists historia_clinica_select_clinica on public.historia_clinica;
create policy historia_clinica_select_clinica on public.historia_clinica
  for select to authenticated
  using (user_id in (select public.usuarios_de_mi_consultorio()) and (select public.es_personal_clinico()));

drop policy if exists historia_clinica_insert_propios on public.historia_clinica;
create policy historia_clinica_insert_propios on public.historia_clinica
  for insert to authenticated
  with check ((select auth.uid()) = user_id and (select public.es_personal_clinico()));

drop policy if exists historia_clinica_owner_guard on public.historia_clinica;
create policy historia_clinica_owner_guard on public.historia_clinica
  as restrictive for all to public
  using (user_id in (select public.usuarios_de_mi_consultorio()) and (select public.es_personal_clinico()))
  with check ((select auth.uid()) = user_id and (select public.es_personal_clinico()));

-- ---------- Registro de cambios: sólo personal clínico ----------
drop policy if exists auditoria_cambios_select_clinica on public.auditoria_cambios;
create policy auditoria_cambios_select_clinica on public.auditoria_cambios
  for select to authenticated
  using (user_id in (select public.usuarios_de_mi_consultorio()) and (select public.es_personal_clinico()));

-- ---------- Archivos (radiografías, etc.): sólo personal clínico ----------
drop policy if exists adjuntos_select_clinica on storage.objects;
create policy adjuntos_select_clinica on storage.objects
  for select to authenticated
  using (
    bucket_id = 'adjuntos'
    and (storage.foldername(name))[1] in (select u::text from public.usuarios_de_mi_consultorio() u)
    and (select public.es_personal_clinico())
  );

drop policy if exists adjuntos_insert_propios on storage.objects;
create policy adjuntos_insert_propios on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'adjuntos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.es_personal_clinico())
  );

-- ---------- Mostrador: lo que ve y guarda la secretaria ----------

-- Datos no clínicos de un paciente (sin odontograma, tratamientos ni
-- observaciones). ultima_atencion es sólo una fecha, para la lista de
-- "pacientes sin control".
create or replace function public.paciente_recepcion_json(p public.pacientes)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select jsonb_build_object(
    'id', p.id,
    'user_id', p.user_id,
    'nombre', p.nombre,
    'dni', p.dni,
    'tel', p.tel,
    'email', p.email,
    'nac', p.nac,
    'obra_social', p.obra_social,
    'ausencias', p.ausencias,
    'pagos', p.pagos,
    'acepta_promos', p.acepta_promos,
    'tiene_observaciones', coalesce(trim(p.obs), '') <> '',
    'ultima_atencion', greatest(
      (select max(left(t ->> 'fecha', 10))
         from jsonb_array_elements(coalesce(p.tratamientos, '[]'::jsonb)) t
        where left(t ->> 'fecha', 10) ~ '^\d{4}-\d{2}-\d{2}$'
          and coalesce((t ->> 'anulado')::text, 'false') <> 'true'),
      (select max(h.fecha_atencion)::text
         from public.historia_clinica h
        where h.paciente_id = p.id and h.tipo = 'tratamiento')
    )
  )
$$;

revoke all on function public.paciente_recepcion_json(public.pacientes) from public, anon, authenticated;

-- Lista de pacientes de la clínica, en versión de mostrador.
create or replace function public.pacientes_recepcion()
returns setof jsonb
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select public.paciente_recepcion_json(p)
  from public.pacientes p
  where public.mi_consultorio() is not null
    and p.user_id in (select public.usuarios_de_mi_consultorio())
  order by p.id
$$;

-- Crea (p_id null) o edita un paciente, tocando SÓLO los campos de
-- mostrador. Devuelve el paciente en versión de mostrador.
create or replace function public.guardar_paciente_recepcion(p_id bigint, p_datos jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  r public.pacientes;
  fila public.pacientes;
begin
  if auth.uid() is null or public.mi_consultorio() is null then
    raise exception 'No tenés acceso a los pacientes de la clínica';
  end if;

  r := jsonb_populate_record(null::public.pacientes, coalesce(p_datos, '{}'::jsonb));
  if coalesce(trim(r.nombre), '') = '' then
    raise exception 'Falta el nombre del paciente';
  end if;

  if p_id is null then
    insert into public.pacientes (user_id, nombre, dni, tel, email, nac, obra_social, ausencias, pagos, acepta_promos)
    values (auth.uid(), r.nombre, r.dni, r.tel, r.email, r.nac, r.obra_social,
            coalesce(r.ausencias, 0), coalesce(r.pagos, '[]'::jsonb), coalesce(r.acepta_promos, false))
    returning * into fila;
  else
    update public.pacientes p
       set nombre = r.nombre,
           dni = r.dni,
           tel = r.tel,
           email = r.email,
           nac = r.nac,
           obra_social = r.obra_social,
           ausencias = coalesce(r.ausencias, p.ausencias),
           pagos = coalesce(r.pagos, p.pagos),
           acepta_promos = coalesce(r.acepta_promos, p.acepta_promos)
     where p.id = p_id
       and p.user_id in (select public.usuarios_de_mi_consultorio())
    returning * into fila;
    if fila.id is null then
      raise exception 'Ese paciente no es de tu clínica';
    end if;
  end if;

  return public.paciente_recepcion_json(fila);
end;
$$;

revoke all on function public.pacientes_recepcion() from public, anon;
revoke all on function public.guardar_paciente_recepcion(bigint, jsonb) from public, anon;
grant execute on function public.pacientes_recepcion() to authenticated;
grant execute on function public.guardar_paciente_recepcion(bigint, jsonb) to authenticated;

-- ---------- Invitar y cambiar perfiles: ahora también "secretaria" ----------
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
  if p_rol not in ('admin', 'odontologa', 'secretaria') then
    raise exception 'Ese perfil no existe';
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
  if p_rol not in ('admin', 'odontologa', 'secretaria') then
    raise exception 'Ese perfil no existe';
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
revoke all on function public.cambiar_rol_miembro(uuid, text) from public, anon;
grant execute on function public.crear_invitacion(text) to authenticated;
grant execute on function public.cambiar_rol_miembro(uuid, text) to authenticated;

commit;
