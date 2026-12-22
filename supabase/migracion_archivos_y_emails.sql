-- ==========================================================
-- ARCHIVOS CLÍNICOS + EMAILS (recordatorios y promociones)
-- ----------------------------------------------------------
-- Ejecutar UNA vez en el SQL Editor de Supabase, después de
-- migracion_historia_clinica.sql.
--
-- Qué hace:
--   * Bucket privado "adjuntos" en Supabase Storage para
--     radiografías, fotos y documentos (png, jpg, jpeg, pdf, doc,
--     docx, xls, xlsx; hasta 20 MB por archivo).
--   * Cada cuenta sólo puede subir y leer archivos dentro de su
--     propia carpeta ({user_id}/...). No hay permiso para modificar
--     ni borrar archivos: forman parte de la historia clínica.
--   * Cada archivo se registra como asiento "adjunto" de la historia
--     clínica (con su huella SHA-256), así queda fechado, con autor
--     y se puede anular con motivo como cualquier otro asiento.
--   * pacientes.acepta_promos: consentimiento para recibir
--     promociones por email (Ley 25.326: hace falta consentimiento
--     y una forma simple de darse de baja).
--   * config.plantillas: textos de los emails, para reutilizarlos
--     cuando se active el envío automático.
-- No modifica ni borra datos existentes.
-- ==========================================================

begin;

-- ---------- Historia clínica: nuevo tipo de asiento "adjunto" ----------
do $$
declare
  restriccion text;
begin
  select con.conname into restriccion
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
   where nsp.nspname = 'public'
     and rel.relname = 'historia_clinica'
     and con.contype = 'c'
     and pg_get_constraintdef(con.oid) ilike '%evolucion%'
   limit 1;
  if restriccion is not null then
    execute format('alter table public.historia_clinica drop constraint %I', restriccion);
  end if;
end;
$$;

alter table public.historia_clinica
  add constraint historia_clinica_tipo_check
  check (tipo in ('tratamiento', 'odontograma', 'evolucion', 'anulacion', 'adjunto'));

-- ---------- Storage: bucket privado ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'adjuntos',
  'adjuntos',
  false,
  20971520,
  array[
    'image/png',
    'image/jpeg',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ]
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists adjuntos_insert_propios on storage.objects;
create policy adjuntos_insert_propios
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'adjuntos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists adjuntos_select_propios on storage.objects;
create policy adjuntos_select_propios
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'adjuntos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Sin políticas de UPDATE ni DELETE: los archivos no se pueden
-- reemplazar ni borrar desde la app.

-- ---------- Emails ----------
alter table public.pacientes
  add column if not exists acepta_promos boolean not null default false;

alter table public.config
  add column if not exists plantillas jsonb not null default '{}'::jsonb;

commit;
