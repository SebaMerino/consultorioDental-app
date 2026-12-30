-- ==========================================================
-- NOMBRE DEL PROFESIONAL: SIN VALOR INICIAL
-- ----------------------------------------------------------
-- Ejecutar UNA vez en el SQL Editor de Supabase. Es segura de correr
-- más de una vez.
--
-- Qué hace:
--   * Las cuentas NUEVAS arrancan con "Tu nombre" vacío en vez de
--     "PERALTA PILAR" (el valor que se puso al crear la app).
--
-- NO modifica ninguna cuenta existente: quien ya tenga ese nombre lo
-- cambia desde Configuración → Tu nombre.
-- ==========================================================

alter table public.config alter column dra set default '';
