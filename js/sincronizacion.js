// ==========================================
// ACTUALIZACIÓN AUTOMÁTICA ENTRE PERSONAS
// ------------------------------------------
// Cuando otra persona de la clínica da un turno, cobra o carga algo,
// la app lo trae sola:
//   * Al instante, si en Supabase está activado el tiempo real
//     (supabase/migracion_tiempo_real.sql).
//   * Igual, como respaldo: al volver a la app (cambiar de pestaña o
//     desbloquear el celular) y cada pocos minutos.
// Nunca actualiza mientras hay una ventana abierta (ficha, turno,
// configuración) ni con cambios sin guardar: espera a que se cierre.
// ==========================================

const SYNC_RESPALDO_MS = 3 * 60 * 1000;   // cada 3 minutos
const SYNC_ESPERA_MS = 1500;              // agrupa varios cambios seguidos
const SYNC_REINTENTO_MS = 4000;           // si hay una ventana abierta

let syncCanal = null;
let syncTimer = null;
let syncRespaldo = null;
let syncEnCurso = false;
let syncUltima = 0;
let syncPromesa = null;  // save() espera a que termine una actualización

function iniciarSincronizacion() {
  detenerSincronizacion();
  if (typeof supabaseClient === 'undefined' || !userIdActual()) return;

  // Tiempo real: avisa cuando cambian turnos, pacientes o la historia
  // clínica. La base sólo manda lo que la persona puede ver.
  try {
    syncCanal = supabaseClient.channel('clinica-' + userIdActual());
    ['turnos', 'pacientes', 'historia_clinica'].forEach(tabla => {
      syncCanal.on('postgres_changes', { event: '*', schema: 'public', table: tabla }, () => programarActualizacion());
    });
    syncCanal.subscribe();
  } catch (e) {
    console.warn('Tiempo real no disponible:', e);
    syncCanal = null;
  }

  syncRespaldo = setInterval(() => {
    if (document.visibilityState === 'visible') programarActualizacion(0);
  }, SYNC_RESPALDO_MS);
  document.addEventListener('visibilitychange', alVolverALaApp);
  window.addEventListener('online', alVolverALaApp);
}

function detenerSincronizacion() {
  if (syncCanal) {
    try { supabaseClient.removeChannel(syncCanal); } catch (e) { /* ya cerrado */ }
    syncCanal = null;
  }
  clearTimeout(syncTimer);
  clearInterval(syncRespaldo);
  syncTimer = null;
  syncRespaldo = null;
  document.removeEventListener('visibilitychange', alVolverALaApp);
  window.removeEventListener('online', alVolverALaApp);
}

function alVolverALaApp() {
  // Al volver después de más de 30 segundos, trae lo nuevo.
  if (document.visibilityState === 'visible' && Date.now() - syncUltima > 30000) programarActualizacion(0);
}

function programarActualizacion(espera = SYNC_ESPERA_MS) {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(actualizarDesdeLaBase, espera);
}

// Hay algo abierto en pantalla que se perdería o se movería al redibujar.
function hayVentanaAbierta() {
  if (document.querySelector('.modal-bg.open')) return true;
  const pop = document.getElementById('ag-pop');
  if (pop && !pop.hidden) return true;
  const visor = document.getElementById('adj-visor');
  if (visor && !visor.hidden) return true;
  return typeof agArrastre !== 'undefined' && !!agArrastre;
}

async function actualizarDesdeLaBase() {
  syncTimer = null;
  if (syncEnCurso || !userIdActual()) return;
  if (hayVentanaAbierta() || (typeof guardadoEnCurso !== 'undefined' && guardadoEnCurso > 0) ||
      (typeof hayCambiosSinGuardar === 'function' && hayCambiosSinGuardar())) {
    programarActualizacion(SYNC_REINTENTO_MS);
    return;
  }
  syncEnCurso = true;
  let terminar;
  syncPromesa = new Promise(r => { terminar = r; });
  try {
    // Se recuerda dónde estaba la pantalla para dejarla igual.
    const scrollVentana = window.scrollY;
    const grilla = document.querySelector('#agenda-grilla .ag-scroll');
    const scrollGrilla = grilla ? { top: grilla.scrollTop, left: grilla.scrollLeft } : null;
    const enfocado = document.activeElement && document.activeElement.id;

    // Si mientras se leía se tocó algo en pantalla, no se pisa: se reintenta.
    const ok = await cargarDatosDesdeSupabase({
      silencioso: true,
      puedeAplicar: () => !hayVentanaAbierta() && !(typeof hayCambiosSinGuardar === 'function' && hayCambiosSinGuardar())
    });
    syncUltima = Date.now();
    if (ok === 'abortado') { programarActualizacion(SYNC_REINTENTO_MS); return; }
    if (!ok) return;
    if (typeof renderAll === 'function') renderAll();

    const grillaNueva = document.querySelector('#agenda-grilla .ag-scroll');
    if (grillaNueva && scrollGrilla) {
      grillaNueva.dataset.posicionado = '1';
      grillaNueva.scrollTop = scrollGrilla.top;
      grillaNueva.scrollLeft = scrollGrilla.left;
    }
    window.scrollTo(0, scrollVentana);
    if (enfocado && document.getElementById(enfocado)) document.getElementById(enfocado).focus({ preventScroll: true });
  } catch (e) {
    console.warn('No se pudo actualizar:', e);
  } finally {
    syncEnCurso = false;
    syncPromesa = null;
    terminar();
  }
}

// Al cerrar una ventana, si quedó una actualización esperando, se hace enseguida.
document.addEventListener('click', () => {
  if (syncTimer && !hayVentanaAbierta()) programarActualizacion(300);
}, true);

// Antes de dar o mover un turno se trae lo último de ese día, para que
// el aviso de "horario ocupado" tenga en cuenta los turnos que acaba de
// dar otra persona aunque la pantalla todavía no se haya actualizado.
async function refrescarTurnosDelDia(fecha) {
  if (!fecha || typeof supabaseClient === 'undefined' || !userIdActual()) return;
  try {
    const { data, error } = await supabaseClient.from('turnos').select('*').eq('fecha', fecha);
    if (error || !data) return;
    const remotos = data.map(mapTurnoDesdeDB);
    const idsRemotos = new Set(remotos.map(t => t.id));
    remotos.forEach(r => {
      const local = turnos.find(t => t.id === r.id);
      if (!local) {
        turnos.push(r);
        marcarGuardado('turnos', r);
        return;
      }
      // Sólo se reemplaza si acá no tiene cambios sin guardar.
      if (ultimoGuardado.turnos.get(local.id) === JSON.stringify(mapTurnoHaciaDB(local, true))) {
        Object.assign(local, r);
        marcarGuardado('turnos', local);
      }
    });
    // Turnos de ese día que otra persona borró.
    for (let i = turnos.length - 1; i >= 0; i--) {
      const t = turnos[i];
      if (t.fecha === fecha && !idsRemotos.has(t.id) && ultimoGuardado.turnos.has(t.id)) turnos.splice(i, 1);
    }
  } catch (e) {
    console.warn('No se pudieron revisar los turnos del día:', e);
  }
}
