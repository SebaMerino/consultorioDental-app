# Consultorio Dental

Aplicación web (PWA) para gestionar pacientes, turnos, agenda, fichas odontológicas y caja de un consultorio.

## Tecnología

- HTML, CSS y JavaScript sin framework ni paso de build.
- Supabase para autenticación y persistencia.
- Netlify para el despliegue (la raíz del repositorio es la carpeta publicada).

## Estructura

```
├── index.html          Única página de la app
├── sw.js               Service worker (caché offline; subir CACHE al cambiar assets)
├── manifest.json       Manifest de la PWA
├── _headers            Encabezados de seguridad para Netlify
├── _redirects          Netlify: bloquea la descarga pública de supabase/ y README
├── css/styles.css      Design system y estilos de todas las vistas
├── js/                 Módulos de la app (se cargan en orden desde index.html)
├── icons/              Logo e íconos de la PWA
├── img/                Ilustraciones locales
└── supabase/           Migraciones SQL para ejecutar en el SQL Editor
```

`index.html`, `sw.js`, `manifest.json`, `_headers` y `_redirects` tienen que quedar en la raíz: el service worker sólo controla las rutas que están debajo de su ubicación y Netlify lee `_headers` y `_redirects` desde la carpeta publicada.

## Preparar la base de datos

Ejecutá una vez, en el SQL Editor del proyecto Supabase y en este orden:

1. `supabase/migracion.sql`: agrega las columnas de pacientes (ausencias, DNI, tratamientos, pagos y odontograma en jsonb).
2. `supabase/migracion_mejoras.sql`: agrega el email de contacto de cada paciente y el historial de cambios de pacientes y turnos.
3. `supabase/migracion_historia_clinica.sql`: activa la historia clínica inalterable (ver abajo) y agrega la matrícula del profesional.
4. `supabase/migracion_archivos_y_emails.sql`: crea el bucket privado `adjuntos` para radiografías y fotos, el consentimiento de promociones de cada paciente y las plantillas de email.
5. `supabase/migracion_duracion_turnos.sql`: agrega la duración de cada turno (los existentes quedan en 30 minutos).
6. `supabase/migracion_equipo.sql`: equipo de la clínica (varias personas por consultorio, con perfil de administradora u odontóloga). Cada cuenta existente pasa a ser una clínica con una sola administradora. Sin esta migración la app funciona como antes.
7. `supabase/migracion_secretaria.sql` (después de la 6): habilita el perfil **secretaria**, que ve la agenda, los datos de contacto y los cobros, pero no la historia clínica, el odontograma, los tratamientos, los archivos ni las observaciones (la base se lo bloquea).
8. `supabase/migracion_agenda_equipo.sql` (después de la 7): **agenda por odontóloga**. Cada turno indica con qué odontóloga es; cada una tiene su color, sus días y horarios (los carga en su Configuración) y en la vista Día se ve una columna por odontóloga. La administradora carga los días bloqueados de toda la clínica (feriados). Con una sola odontóloga, o sin esta migración, la agenda se ve como antes.
9. `supabase/migracion_nombre_profesional.sql`: las cuentas nuevas arrancan con "Tu nombre" vacío (antes quedaba un nombre de ejemplo). No cambia cuentas existentes.
10. `supabase/migracion_tiempo_real.sql`: activa el tiempo real de Supabase para que lo que carga una persona de la clínica les aparezca al instante a las demás. Sin esta migración la app igual se actualiza sola al volver a ella y cada 3 minutos.
11. `supabase/migracion_atiende_pacientes.sql`: agrega la opción "Atiendo pacientes" para quienes tienen perfil Administración (si no atienden, no aparecen en la agenda ni se les asignan turnos). Sin esta migración la opción no aparece y todo funciona como antes.

Mientras la migración 3 no esté aplicada, la app sigue guardando los tratamientos como antes.

El historial registra la fecha, la acción y los nombres de los campos modificados, sin guardar copias de datos clínicos. La tabla aplica RLS y solo permite consultar el historial de la cuenta propietaria. El registro empieza al instalar la migración; no reconstruye cambios anteriores.

La migración activa RLS y configura el acceso a pacientes, turnos y configuración para que cada cuenta solo lea o modifique sus propias filas. También agrega una regla restrictiva que evita que una política permisiva más amplia anule ese aislamiento. La clave publicable del navegador no reemplaza las políticas de RLS.
Al cerrar sesión también se eliminan de la memoria de la página los datos clínicos cargados.

## Configuración y sección Clínica

- **Mi configuración** (engranaje de arriba, en todas las pantallas): lo de cada persona. Nombre, matrícula, días y horarios de atención, días bloqueados propios (vacaciones) y modo compacto.
- **Clínica** (barra lateral en la PC; en el celular, desde Mi configuración → Clínica y equipo): lo de toda la clínica. Nombre, equipo e invitaciones, feriados de la clínica y copia de seguridad. La administradora lo puede cambiar; el resto del equipo lo ve sin poder modificarlo.

## Varias personas a la vez

- La app se actualiza sola cuando otra persona de la clínica da un turno, cobra o carga algo (al instante con `migracion_tiempo_real.sql`; si no, al volver a la app y cada 3 minutos). Nunca actualiza con una ventana abierta o con cambios sin guardar.
- Al guardar, sólo se mandan los datos que cambiaron y se combinan con los de las demás: si dos personas cargan un pago al mismo paciente quedan los dos, y el odontograma se combina pieza por pieza.
- Antes de dar o mover un turno se revisan los turnos de ese día en la base, para no superponerlo con uno que otra persona acaba de dar.

## Historia clínica inalterable

Pensada para cumplir la Ley 26.529 y el Decreto 1089/2012:

- Cada tratamiento y cada cambio del odontograma es un asiento nuevo en la tabla `historia_clinica`. La base fija la fecha y hora, la cuenta y el autor (nombre y matrícula de Configuración).
- Los asientos no se pueden editar ni borrar (trigger, permisos y RLS). Un error se corrige con **Anular**, que crea un asiento de anulación con el motivo; el original queda tachado pero visible.
- Cada asiento lleva un código SHA-256 encadenado con el anterior. `verificar_historia_clinica()` recalcula la cadena y detecta cualquier alteración hecha por fuera de la app.
- Si se elimina un paciente, su historia clínica se conserva.
- Desde la pestaña **Historial** de la ficha se exporta la historia clínica completa para imprimir o guardar en PDF (copia para el paciente).
- Los tratamientos cargados antes de activarla se muestran como "registros anteriores", sin hora ni autor certificados.

El guardado de pacientes, turnos y configuración envía sólo las filas que cambiaron, para que dos dispositivos no se pisen los datos.

## Odontograma

- Notación FDI (piezas 11–48 y temporales 51–85), con diagrama de 5 caras por pieza.
- Convención de colores: rojo para patología o prestación a realizar, azul para prestación existente o realizada.
- Al registrar un tratamiento con tipo de prestación y pieza (por ejemplo "Extracción 47" o "Resina 25"), el odontograma se actualiza solo.
- Se guarda en la columna `odontograma` (jsonb) como `{ "16": { "estado": "endodoncia", "caras": { "O": "obturacion" } } }`. El formato anterior (texto por pieza) se sigue leyendo.

## Archivos clínicos

- La pestaña **Archivos** de la ficha guarda radiografías, fotos y documentos (png, jpg, jpeg, pdf, doc, docx, xls, xlsx; hasta 20 MB). En el celular, **Sacar foto** abre la cámara.
- Se guardan en el bucket privado `adjuntos` de Supabase Storage, en la carpeta de cada cuenta. Las políticas sólo permiten subir y leer los archivos propios; no hay permiso para reemplazarlos ni borrarlos.
- Cada archivo es un asiento `adjunto` de la historia clínica, con su huella SHA-256. Se corrige con **Anular**, igual que cualquier otro asiento.
- Requiere las migraciones 3 y 4.

## Recordatorios por email y promociones

- Versión asistida: la app arma cada email y lo abre listo en Gmail; se envía con un clic. No hay envío automático todavía.
- **Alertas → Recordatorios por email** lista los turnos de mañana de pacientes con email, y marca los que ya se prepararon.
- **Campaña / plantillas**: envía promociones sólo a pacientes que aceptaron recibirlas (casilla en la ficha, Ley 25.326), siempre con el pie para darse de baja. Se puede preparar un email por paciente o uno solo con todos en copia oculta (CCO).
- **Alertas → Cumpleaños** muestra los cumpleaños de hoy y de los próximos 7 días (según la fecha de nacimiento) para mandar un saludo por email o WhatsApp. No es publicidad, así que no requiere la casilla de promociones.
- Las plantillas de recordatorio, cumpleaños y promoción se guardan en `config.plantillas` y admiten `{nombre}`, `{profesional}`, `{fecha}` y `{hora}`.
- Para que el envío sea automático hace falta un dominio propio y un proveedor de email (por ejemplo Resend) llamado desde una Edge Function de Supabase con un cron diario; las plantillas y el consentimiento ya quedan listos para eso.

## Exportaciones y agenda

- Las exportaciones descargan CSV. Incluyen datos personales y de contacto, por lo que deben guardarse y compartirse con cuidado.
- La agenda permite filtrar turnos por texto y estado, y evita asignar el mismo horario a dos turnos activos.
- Vistas **Lista**, **Día** y **Semana** (cada dispositivo recuerda la suya; en el celular arranca en Lista y la Semana no se ofrece). En la grilla, un clic en un horario libre abre el turno con fecha y hora cargadas, y con el mouse se arrastra un turno para moverlo (pide confirmación; si estaba confirmado vuelve a "sin confirmar"). En pantallas táctiles el arrastre está desactivado y se usa **Reprogramar**.
- Cada turno tiene una **duración** (15 min a 2 horas; 30 por defecto) y la grilla lo dibuja con ese largo. Si un turno se superpone con otro, la app avisa y pide confirmación. Requiere ejecutar `supabase/migracion_duracion_turnos.sql`; sin esa migración el campo no aparece y todos los turnos ocupan 30 minutos.
- El panel **Para hacer** muestra los horarios libres de los próximos 7 días, los turnos de mañana sin confirmar y los pacientes sin visitas hace más de 6 meses y sin turno futuro, con un mensaje de WhatsApp para invitarlos a control.
- **Modo compacto** (Configuración): más turnos por pantalla para la recepción. Se guarda sólo en el dispositivo.

## Seguridad de la página

- `_headers` aplica una política de seguridad de contenido (CSP) obligatoria: sólo se cargan scripts, estilos, fuentes y conexiones de este sitio, de Supabase, de jsDelivr y de Google Fonts. Si se agrega un servicio externo nuevo, hay que sumarlo ahí o el navegador lo bloquea.
- La librería de Supabase se carga en una versión fija (`@supabase/supabase-js@2.121.0`) con verificación de integridad (`integrity="sha384-…"`). Para actualizarla, cambiar la versión en `index.html` y recalcular el hash del archivo nuevo; si el hash no coincide, el navegador no la carga.

## Ejecución local

Desde la carpeta del proyecto, ejecutá `python -m http.server 5500` y abrí `http://localhost:5500` en el navegador. Para guardar o cargar datos hace falta configurar una cuenta y conexión con el proyecto Supabase correspondiente.

Si cambiás archivos de `css/`, `js/`, `icons/` o `img/`, subí la versión de `CACHE` en `sw.js` para que los dispositivos instalados descarguen la versión nueva.
