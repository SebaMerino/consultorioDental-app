# Consultorio Dental

Aplicación web para gestionar pacientes, turnos, agenda y fichas odontológicas.

## Tecnología

- HTML, CSS y JavaScript sin framework.
- Supabase para autenticación y persistencia.
- Netlify para el despliegue.

## Preparar la base de datos

Antes de usar la versión actualizada, ejecutá `migracion_mejoras.sql` una vez en el SQL Editor del proyecto Supabase. La migración agrega el email de contacto de cada paciente y el historial de cambios de pacientes y turnos.

El historial registra la fecha, la acción y los nombres de los campos modificados, sin guardar copias de datos clínicos. La tabla aplica RLS y solo permite consultar el historial de la cuenta propietaria. El registro empieza al instalar la migración; no reconstruye cambios anteriores.

La migración activa RLS y configura el acceso a pacientes, turnos y configuración para que cada cuenta solo lea o modifique sus propias filas. También agrega una regla restrictiva que evita que una política permisiva más amplia anule ese aislamiento. La clave publicable del navegador no reemplaza las políticas de RLS.
Al cerrar sesión también se eliminan de la memoria de la página los datos clínicos cargados.

## Recordatorios y exportaciones

- Los botones de email preparan un borrador en el programa de correo del dispositivo. No envían emails automáticamente.
- Los pacientes necesitan tener un email guardado para que aparezca esa acción.
- Las exportaciones descargan CSV. Incluyen datos personales y de contacto, por lo que deben guardarse y compartirse con cuidado.
- La agenda permite filtrar turnos por texto y estado, y evita asignar el mismo horario a dos turnos activos.

## Ejecución local

Desde la carpeta del proyecto, ejecutá `python -m http.server 8000` y abrí `http://localhost:8000` en el navegador. Para guardar o cargar datos hace falta configurar una cuenta y conexión con el proyecto Supabase correspondiente.

## Pruebas

Con el servidor local en marcha, abrí `http://localhost:8000/tests/regression.html`. Las pruebas se ejecutan en el navegador y cubren la protección de CSV, el borrador de email, la validación de horarios duplicados y la limpieza de datos al cerrar sesión.
