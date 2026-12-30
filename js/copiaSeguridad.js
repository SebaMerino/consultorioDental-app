// ==========================================
// COPIA DE SEGURIDAD DESCARGABLE
// ==========================================
// Descarga un archivo .json con TODOS los datos de la cuenta, leídos de
// nuevo desde Supabase en el momento (no sólo lo que está en pantalla).
// Gracias a RLS cada cuenta sólo puede leer sus propios datos.
//
// Los archivos adjuntos (radiografías, PDF...) no van adentro: sólo su
// lista (nombre, fecha, huella SHA-256), que ya viene en los asientos
// de la historia clínica.

const COPIA_TAMANO_PAGINA = 1000; // Supabase devuelve como máximo 1000 filas por consulta

// Lee todas las filas de una tabla, de a 1000. Si la tabla todavía no
// existe (migración no aplicada) devuelve { filas: [], error }.
async function leerTablaCompleta(tabla) {
  const filas = [];
  for (let desde = 0; ; desde += COPIA_TAMANO_PAGINA) {
    const { data, error } = await supabaseClient
      .from(tabla)
      .select('*')
      .order('id', { ascending: true })
      .range(desde, desde + COPIA_TAMANO_PAGINA - 1);
    if (error) return { filas, error };
    filas.push(...(data || []));
    if (!data || data.length < COPIA_TAMANO_PAGINA) return { filas, error: null };
  }
}

function descargarArchivoJSON(nombre, objeto) {
  const blob = new Blob([JSON.stringify(objeto, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  enlace.hidden = true;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function descargarCopiaSeguridad() {
  const user = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
  if (!user) return mostrarError('Iniciá sesión para descargar la copia de seguridad.');
  if (typeof esAdminEquipo === 'function' && !esAdminEquipo()) {
    return mostrarError('Sólo la administradora de la clínica puede descargar la copia de seguridad.');
  }
  if (!confirm('Se descargará un archivo con TODOS los datos de tu consultorio, incluida la historia clínica de los pacientes. Guardalo en un lugar seguro y no lo compartas. ¿Continuar?')) return;

  // El botón tiene un ícono: sólo se deshabilita, sin cambiarle el texto.
  const boton = document.getElementById('btn-copia-seguridad');
  if (boton) { boton.disabled = true; boton.setAttribute('aria-busy', 'true'); }
  try {
    // Pacientes, turnos y configuración son obligatorios; historia clínica
    // y registro de cambios dependen de migraciones que pueden no estar.
    const [pac, tur, hc, aud, cfg] = await Promise.all([
      leerTablaCompleta('pacientes'),
      leerTablaCompleta('turnos'),
      leerTablaCompleta('historia_clinica'),
      leerTablaCompleta('auditoria_cambios'),
      supabaseClient.from('config').select('*').maybeSingle()
    ]);

    const errorGrave = pac.error || tur.error || cfg.error;
    if (errorGrave) {
      console.error('Error preparando la copia de seguridad:', errorGrave.message);
      mostrarError('No se pudo preparar la copia de seguridad. Revisá tu conexión e intentá de nuevo.');
      return;
    }
    if (hc.error) console.warn('Copia sin historia clínica:', hc.error.message);
    if (aud.error) console.warn('Copia sin registro de cambios:', aud.error.message);

    const copia = {
      tipo: 'copia-de-seguridad-consultorio-dental',
      version: 1,
      fecha: new Date().toISOString(),
      cuenta: { email: user.email || '', profesional: nombreProfesionalActual() },
      aviso: 'Contiene datos personales y de salud (Ley 25.326). Guardalo en un lugar seguro. Los archivos adjuntos no están incluidos: se descargan desde la ficha de cada paciente.',
      cantidades: {
        pacientes: pac.filas.length,
        turnos: tur.filas.length,
        historia_clinica: hc.filas.length,
        auditoria_cambios: aud.filas.length
      },
      config: cfg.data || null,
      pacientes: pac.filas,
      turnos: tur.filas,
      historia_clinica: hc.filas,
      auditoria_cambios: aud.filas,
      // Equipo de la clínica (si se aplicó migracion_equipo.sql)
      clinica: typeof equipoDisponible !== 'undefined' && equipoDisponible ? {
        consultorio: consultorioActual,
        miembros: miembrosEquipo.map(m => ({ nombre: m.nombre, email: m.email, rol: m.rol, activo: m.activo, desde: m.created_at }))
      } : null
    };

    descargarArchivoJSON('copia-consultorio-' + fechaStr(new Date()) + '.json', copia);
    mostrarMensaje('Copia de seguridad descargada: ' + pac.filas.length + ' pacientes y ' + tur.filas.length + ' turnos.', 'success');
  } catch (e) {
    console.error('Error preparando la copia de seguridad:', e);
    mostrarError('No se pudo preparar la copia de seguridad. Revisá tu conexión e intentá de nuevo.');
  } finally {
    if (boton) { boton.disabled = false; boton.removeAttribute('aria-busy'); }
  }
}
