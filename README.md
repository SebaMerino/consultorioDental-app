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

Mientras la migración 3 no esté aplicada, la app sigue guardando los tratamientos como antes.

El historial registra la fecha, la acción y los nombres de los campos modificados, sin guardar copias de datos clínicos. La tabla aplica RLS y solo permite consultar el historial de la cuenta propietaria. El registro empieza al instalar la migración; no reconstruye cambios anteriores.

La migración activa RLS y configura el acceso a pacientes, turnos y configuración para que cada cuenta solo lea o modifique sus propias filas. También agrega una regla restrictiva que evita que una política permisiva más amplia anule ese aislamiento. La clave publicable del navegador no reemplaza las políticas de RLS.
Al cerrar sesión también se eliminan de la memoria de la página los datos clínicos cargados.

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

## Recordatorios y exportaciones

- Los botones de email preparan un borrador en el programa de correo del dispositivo. No envían emails automáticamente.
- Los pacientes necesitan tener un email guardado para que aparezca esa acción.
- Las exportaciones descargan CSV. Incluyen datos personales y de contacto, por lo que deben guardarse y compartirse con cuidado.
- La agenda permite filtrar turnos por texto y estado, y evita asignar el mismo horario a dos turnos activos.

## Ejecución local

Desde la carpeta del proyecto, ejecutá `python -m http.server 5500` y abrí `http://localhost:5500` en el navegador. Para guardar o cargar datos hace falta configurar una cuenta y conexión con el proyecto Supabase correspondiente.

Si cambiás archivos de `css/`, `js/`, `icons/` o `img/`, subí la versión de `CACHE` en `sw.js` para que los dispositivos instalados descarguen la versión nueva.
