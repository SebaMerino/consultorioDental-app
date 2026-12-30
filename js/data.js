// ==========================================
// FUNCIONES DE PERSISTENCIA (Supabase)
// ==========================================
// Reemplaza el viejo esquema de localStorage. Los datos "planos" de
// paciente/turno/config viven en columnas normales; los anidados
// (tratamientos, pagos, odontograma, dias, bloqueados) viven en
// columnas jsonb (ver supabase/migracion.sql).
//
// Convención: en la app (JS) los campos van en camelCase
// (obraSocial, pacId, esSugerido). En Supabase (Postgres) van en
// snake_case (obra_social, paciente_id, es_sugerido). Las funciones
// mapXxxDesdeDB / mapXxxHaciaDB hacen esa traducción en un solo lugar.

// 'HH:MM:SS' -> 'HH:MM'. Si una columna es tipo `time`, Postgres
// devuelve los segundos; si es `text`, ya viene en 'HH:MM' y esto no
// hace nada. Defensivo en los dos casos.
function normalizarHora(h) {
  return typeof h === 'string' ? h.slice(0, 5) : h;
}

function userIdActual() {
  const user = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
  return user ? user.id : null;
}

// ------------------------------------------
// Mapeo pacientes
// ------------------------------------------

function mapPacienteDesdeDB(row) {
  return {
    id: row.id,
    nombre: row.nombre,
    dni: row.dni || '',
    tel: row.tel,
    email: row.email || '',
    nac: row.nac || '',
    obraSocial: row.obra_social || '',
    obs: row.obs || '',
    ausencias: row.ausencias || 0,
    tratamientos: row.tratamientos || [],
    pagos: row.pagos || [],
    odontograma: row.odontograma || {},
    aceptaPromos: !!row.acepta_promos,
    // Sólo en la versión de mostrador (perfil secretaria, ver
    // migracion_secretaria.sql): no trae obs, tratamientos ni odontograma.
    tieneObservaciones: !!row.tiene_observaciones || !!row.obs,
    ultimaAtencion: row.ultima_atencion || ''
  };
}

// true si la persona conectada tiene perfil secretaria (equipo.js).
function esSecretariaActual() {
  return typeof esSecretariaEquipo === 'function' && esSecretariaEquipo();
}

// Campos que la secretaria puede guardar (los mismos que acepta
// guardar_paciente_recepcion en la base).
function mapPacienteRecepcion(p) {
  return {
    nombre: p.nombre,
    dni: p.dni || null,
    tel: p.tel,
    email: p.email || null,
    nac: p.nac || null,
    obra_social: p.obraSocial || null,
    ausencias: p.ausencias || 0,
    pagos: p.pagos || [],
    acepta_promos: !!p.aceptaPromos
  };
}

// incluirId=false cuando todavía no existe en la base (insert nuevo,
// que Supabase le asigne el id).
function mapPacienteHaciaDB(p, incluirId = true) {
  if (esSecretariaActual()) {
    const recepcion = mapPacienteRecepcion(p);
    if (incluirId) recepcion.id = p.id;
    return recepcion;
  }
  const fila = {
    user_id: userIdActual(),
    nombre: p.nombre,
    dni: p.dni || null,
    tel: p.tel,
    email: p.email || null,
    nac: p.nac || null,
    obra_social: p.obraSocial || null,
    obs: p.obs || null,
    ausencias: p.ausencias || 0,
    // Los tratamientos que vienen de la historia clínica inalterable
    // (hcId) viven en su propia tabla: acá sólo se guardan los viejos.
    tratamientos: (p.tratamientos || []).filter(t => !t.hcId),
    pagos: p.pagos || [],
    odontograma: p.odontograma || {}
  };
  // Columna de migracion_archivos_y_emails.sql
  if (extrasDisponibles) fila.acepta_promos = !!p.aceptaPromos;
  if (incluirId) fila.id = p.id;
  return fila;
}

// ------------------------------------------
// Mapeo turnos
// ------------------------------------------

function mapTurnoDesdeDB(row) {
  return {
    id: row.id,
      pacId: row.paciente_id,
    tel: row.tel,
    fecha: row.fecha,
    hora: normalizarHora(row.hora),
    motivo: row.motivo || '',
    confirmado: !!row.confirmado,
    estado: row.estado,
    recurrente: row.recurrente || null,
    duracion: Number(row.duracion) || 30,
    esSugerido: !!row.es_sugerido,
    profesionalId: row.profesional_id || null
  };
}

function mapTurnoHaciaDB(t, incluirId = true) {
  const fila = {
    user_id: userIdActual(),
      paciente_id: t.pacId,
    tel: t.tel,
    fecha: t.fecha,
    hora: t.hora,
    motivo: t.motivo || null,
    confirmado: !!t.confirmado,
    estado: t.estado,
    recurrente: t.recurrente || null,
    es_sugerido: !!t.esSugerido
  };
  // La columna existe sólo si se aplicó migracion_duracion_turnos.sql.
  if (duracionDisponible) fila.duracion = Number(t.duracion) || 30;
  // La columna existe sólo si se aplicó migracion_agenda_equipo.sql.
  if (typeof agendaEquipoDisponible !== 'undefined' && agendaEquipoDisponible) fila.profesional_id = t.profesionalId || null;
  if (incluirId) fila.id = t.id;
  return fila;
}

// ------------------------------------------
// Mapeo config (una fila por usuario, ya creada por el trigger
// on_auth_user_created)
// ------------------------------------------

function mapConfigDesdeDB(row) {
  return {
    dra: row.dra || '',
    dias: row.dias || [1, 2, 3, 4, 5],
    desde: normalizarHora(row.desde),
    hasta: normalizarHora(row.hasta),
    bloqueados: row.bloqueados || [],
    matricula: row.matricula || '',
    plantillas: row.plantillas || {}
  };
}

function mapConfigHaciaDB(c) {
  const fila = {
    user_id: userIdActual(),
    dra: c.dra,
    dias: c.dias,
    desde: c.desde,
    hasta: c.hasta,
    bloqueados: c.bloqueados
  };
  // La columna matricula existe sólo con migracion_historia_clinica.sql
  if (hcDisponible) fila.matricula = c.matricula || null;
  if (extrasDisponibles) fila.plantillas = c.plantillas || {};
  return fila;
}

// ==========================================
// VARIABLES GLOBALES
// ==========================================
// Arrancan vacías / con defaults. Se llenan de verdad recién después
// de cargarDatosDesdeSupabase(), que se llama una vez que hay sesión
// (ver login.js -> arrancarApp() -> initApp() en main.js).

let config = {
  dra: '',
  dias: [1, 2, 3, 4, 5],
  desde: '09:00',
  hasta: '18:00',
  bloqueados: []
};

let pacientes = [];
let turnos = [];
let detPacId = null;

// Historia clínica inalterable (tabla historia_clinica). hcDisponible
// queda en false si todavía no se aplicó la migración: en ese caso la
// app sigue guardando los tratamientos como antes.
let historiaClinica = [];
let hcDisponible = false;
// true cuando se aplicó migracion_archivos_y_emails.sql (archivos,
// consentimiento de promociones y plantillas de email).
let extrasDisponibles = false;
// true cuando se aplicó migracion_duracion_turnos.sql (columna duracion).
let duracionDisponible = false;

// Última versión guardada de cada fila, para mandar a Supabase sólo
// lo que cambió (ver guardarEstadoActual).
const ultimoGuardado = { pacientes: new Map(), turnos: new Map(), config: null };

function marcarGuardado(tipo, objeto) {
  if (tipo === 'pacientes') ultimoGuardado.pacientes.set(objeto.id, JSON.stringify(mapPacienteHaciaDB(objeto, true)));
  else if (tipo === 'turnos') ultimoGuardado.turnos.set(objeto.id, JSON.stringify(mapTurnoHaciaDB(objeto, true)));
  else if (tipo === 'config') ultimoGuardado.config = JSON.stringify(mapConfigHaciaDB(objeto));
}

function marcarTodoGuardado() {
  ultimoGuardado.pacientes.clear();
  ultimoGuardado.turnos.clear();
  pacientes.forEach(p => marcarGuardado('pacientes', p));
  turnos.forEach(t => marcarGuardado('turnos', t));
  marcarGuardado('config', config);
}

function limpiarDatosEnMemoria() {
  if (typeof detenerSincronizacion === 'function') detenerSincronizacion();
  config = {
    dra: '',
    dias: [1, 2, 3, 4, 5],
    desde: '09:00',
    hasta: '18:00',
    bloqueados: []
  };
  pacientes = [];
  turnos = [];
  detPacId = null;
  historiaClinica = [];
  hcDisponible = false;
  extrasDisponibles = false;
  duracionDisponible = false;
  if (typeof liberarArchivosEnMemoria === 'function') liberarArchivosEnMemoria();
  if (typeof limpiarEquipoEnMemoria === 'function') limpiarEquipoEnMemoria();
  const avisoBaja = document.getElementById('aviso-baja-equipo');
  if (avisoBaja) avisoBaja.remove();
  ultimoGuardado.pacientes.clear();
  ultimoGuardado.turnos.clear();
  ultimoGuardado.config = null;

  [
    'lista-hoy', 'lista-prox', 'lista-pacientes', 'cal-detalle',
    'cal-grid', 'd-tratamientos', 'd-deudas', 'chart-turnos', 'chart-ingresos',
    'alerta-hoy', 'alerta-confirm', 'alerta-ausencias', 'dp-obs-wrap',
    'dp-ausencias-badge', 'dp-deuda', 'dp-trats', 'dp-pagos',
    'dp-turnos-pac', 'dp-historial', 'det-datos'
  ].forEach(id => {
    const elemento = document.getElementById(id);
    if (elemento) elemento.replaceChildren();
  });

  ['dp-nombre', 'dp-tel', 'dp-avatar', 's-hoy', 's-sem', 'd-turnos', 'd-ingresos', 'd-cancelados', 'd-ausentes'].forEach(id => {
    const elemento = document.getElementById(id);
    if (elemento) elemento.textContent = '';
  });

  document.querySelectorAll('#m-paciente input, #m-paciente textarea, #m-turno input, #m-turno textarea, #m-detalle input, #m-detalle textarea').forEach(elemento => {
    elemento.value = '';
  });
  document.querySelectorAll('#det-odonto .diente').forEach(diente => {
    diente.classList.remove('caries', 'tratado', 'extraccion', 'corona', 'ausente');
    const icono = diente.querySelector('.d-ico');
    if (icono) icono.textContent = '';
  });
  ['f-pac', 'agenda-buscar'].forEach(id => {
    const elemento = document.getElementById(id);
    if (elemento) elemento.value = '';
  });
  const filtroEstado = document.getElementById('agenda-estado');
  if (filtroEstado) filtroEstado.value = 'todos';
  document.querySelectorAll('.modal-bg.open').forEach(modal => modal.classList.remove('open'));
  if (typeof turnoEditId !== 'undefined') turnoEditId = null;
  if (typeof estadoOdonto !== 'undefined') estadoOdonto = 'caries';
}

// ==========================================
// CARGA INICIAL DESDE SUPABASE
// ==========================================
// Gracias a RLS ("user_id = auth.uid()"), estos SELECT ya devuelven
// solo los datos del usuario logueado: no hace falta filtrar por
// user_id acá.

// Detecta si la tabla turnos ya tiene la columna duracion. Sin la
// migración la app sigue funcionando igual, con turnos de 30 minutos.
async function detectarDuracion(filas) {
  if (filas && filas.length) return Object.prototype.hasOwnProperty.call(filas[0], 'duracion');
  const { error } = await supabaseClient.from('turnos').select('duracion').limit(1);
  return !error;
}

// opciones.silencioso: no muestra error (actualización automática).
// opciones.puedeAplicar(): si devuelve false después de leer, no se
// reemplaza nada (por ejemplo, porque justo se tocó algo en pantalla).
async function cargarDatosDesdeSupabase(opciones = {}) {
  // Equipo de la clínica (migracion_equipo.sql) primero: el perfil
  // decide qué se puede leer. Sin la migración no cambia nada.
  if (typeof cargarEquipo === 'function') {
    try {
      await cargarEquipo();
    } catch (e) {
      console.warn('No se pudo cargar el equipo:', e);
    }
  }
  const secretaria = esSecretariaActual();

  const [pacRes, turRes, cfgRes, hcRes] = await Promise.all([
    // La secretaria sólo recibe la versión de mostrador (sin datos clínicos).
    secretaria
      ? supabaseClient.rpc('pacientes_recepcion')
      : supabaseClient.from('pacientes').select('*').order('id', { ascending: true }),
    supabaseClient.from('turnos').select('*').order('id', { ascending: true }),
    supabaseClient.from('config').select('*').maybeSingle(),
    secretaria
      ? Promise.resolve({ data: null, error: { message: 'perfil secretaria' } })
      : supabaseClient.from('historia_clinica').select('*').order('id', { ascending: true })
  ]);

  if (opciones.puedeAplicar && !opciones.puedeAplicar()) return 'abortado';
  if (pacRes.error) console.error('Error cargando pacientes:', pacRes.error.message);
  if (turRes.error) console.error('Error cargando turnos:', turRes.error.message);
  if (cfgRes.error) console.error('Error cargando config:', cfgRes.error.message);

  extrasDisponibles = !!(cfgRes.data && Object.prototype.hasOwnProperty.call(cfgRes.data, 'plantillas'));
  pacientes = (pacRes.data || []).map(mapPacienteDesdeDB);
  turnos = (turRes.data || []).map(mapTurnoDesdeDB);
  duracionDisponible = await detectarDuracion(turRes.data);
  if (cfgRes.data) config = mapConfigDesdeDB(cfgRes.data);

  if (hcRes.error) {
    // Lo más común: la migración todavía no se aplicó (o el perfil es
    // secretaria). No es un error para el usuario.
    if (!secretaria) console.warn('Historia clínica inalterable no disponible:', hcRes.error.message);
    hcDisponible = false;
    historiaClinica = [];
  } else {
    hcDisponible = true;
    historiaClinica = hcRes.data || [];
  }
  pacientes.forEach(p => aplicarHistoriaClinica(p));
  marcarTodoGuardado();
  if (typeof aplicarPermisosEquipo === 'function') aplicarPermisosEquipo();

  const huboError = pacRes.error || turRes.error || cfgRes.error;
  if (huboError && !opciones.silencioso && typeof mostrarError === 'function') {
    mostrarError('No se pudieron cargar tus datos. Revisá tu conexión y recargá la página.');
  }
  return !huboError;
}

// ==========================================
// GUARDADO
// ==========================================
// save() sincroniza lo que hay en memoria (pacientes, turnos,
// config) contra Supabase mediante updates. Es la estrategia de
// transición: permite que el resto de la app (agenda.js,
// detallePaciente.js, odontograma.js, alertas.js, config.js), que hoy
// mutan el objeto en memoria y después llaman a save(), sigan
// funcionando SIN cambios.
//
// Funciona bien para actualizaciones de filas que ya existen en la
// base (ya tienen id real). Para ALTA de pacientes/turnos nuevos no
// se usa esto: se usa AppState.agregarPaciente()/agregarTurno(), que
// insertan una sola fila y dejan que Supabase genere el id (ver
// appState.js) — así se evita el riesgo de ids duplicados si el
// usuario tiene la app abierta en más de un dispositivo.
//
// Sólo actualiza las filas que cambiaron desde la última carga o el
// último guardado (ver ultimoGuardado / marcarGuardado).
let saveQueue = Promise.resolve();

// ------------------------------------------
// Combinar cambios de varias personas
// ------------------------------------------
// Cuando dos personas tienen la app abierta, cada una puede tener una
// copia algo vieja de un paciente. Para no borrar lo que cargó la otra,
// al guardar se compara: lo que había la última vez (base), lo que hay
// en pantalla (local) y lo que hay ahora en la base (remoto).
//   * Listas (pagos, tratamientos): se suman los movimientos nuevos y se
//     quitan los que se borraron acá; los que agregó otra persona quedan.
//   * Objetos (odontograma): se combina pieza por pieza.
//   * Datos simples (teléfono, email...): manda lo cambiado acá.

function claveItem(item) {
  return JSON.stringify(item);
}

function combinarListas(base, local, remoto) {
  const contar = lista => {
    const m = new Map();
    (lista || []).forEach(it => { const k = claveItem(it); m.set(k, (m.get(k) || 0) + 1); });
    return m;
  };
  const cBase = contar(base);
  const cLocal = contar(local);
  // Nuevos acá: están en local más veces que en base.
  const nuevos = [];
  const usadosLocal = new Map();
  (local || []).forEach(it => {
    const k = claveItem(it);
    const usados = (usadosLocal.get(k) || 0) + 1;
    usadosLocal.set(k, usados);
    if (usados > (cBase.get(k) || 0)) nuevos.push(it);
  });
  // Borrados acá: están en base más veces que en local.
  const borrar = new Map();
  cBase.forEach((n, k) => { const d = n - (cLocal.get(k) || 0); if (d > 0) borrar.set(k, d); });
  const resultado = [];
  (remoto || []).forEach(it => {
    const k = claveItem(it);
    const pendientes = borrar.get(k) || 0;
    if (pendientes > 0) { borrar.set(k, pendientes - 1); return; }
    resultado.push(it);
  });
  // Los nuevos van primero, como cuando se agregan en pantalla (unshift).
  return nuevos.concat(resultado);
}

function combinarObjetos(base, local, remoto) {
  const res = Object.assign({}, remoto || {});
  const b = base || {};
  const l = local || {};
  new Set([...Object.keys(b), ...Object.keys(l)]).forEach(k => {
    if (claveItem(b[k]) === claveItem(l[k])) return; // no cambió acá
    if (l[k] === undefined) delete res[k];
    else res[k] = l[k];
  });
  return res;
}

function combinarValor(base, local, remoto) {
  if (claveItem(base) === claveItem(local)) return remoto;
  if (Array.isArray(local) && Array.isArray(base) && Array.isArray(remoto)) return combinarListas(base, local, remoto);
  if (local && typeof local === 'object' && !Array.isArray(local) && remoto && typeof remoto === 'object' && !Array.isArray(remoto)) {
    return combinarObjetos(base, local, remoto);
  }
  return local;
}

// Claves que cambiaron entre la última versión guardada y la actual.
function clavesCambiadas(base, actual) {
  return Object.keys(actual).filter(k => k !== 'id' && claveItem(base ? base[k] : undefined) !== claveItem(actual[k]));
}

// Versión actual de un paciente en la base (null si no se pudo leer).
async function leerPacienteRemoto(id) {
  if (esSecretariaActual()) {
    const { data, error } = await supabaseClient.rpc('pacientes_recepcion');
    if (error || !data) return null;
    const p = data.find(x => Number(x.id) === Number(id));
    return p ? mapPacienteRecepcion(mapPacienteDesdeDB(p)) : null;
  }
  const { data, error } = await supabaseClient.from('pacientes').select('*').eq('id', id).maybeSingle();
  if (error || !data) return null;
  return data;
}

// Guarda un paciente cambiado sin pisar lo que cargó otra persona.
// Devuelve { error } como las llamadas de Supabase.
async function guardarPacienteCombinado(p, firmaAnterior) {
  const actual = mapPacienteHaciaDB(p, true);
  const base = firmaAnterior ? JSON.parse(firmaAnterior) : null;
  const cambiadas = base ? clavesCambiadas(base, actual) : Object.keys(actual).filter(k => k !== 'id');
  if (!cambiadas.length) return { error: null, firma: JSON.stringify(actual) };

  const remoto = base ? await leerPacienteRemoto(p.id) : null;
  const final = {};
  if (esSecretariaActual()) {
    // La función de mostrador guarda todos sus campos juntos: los que no
    // cambió acá se toman de la base para no pisar los de otra persona.
    Object.keys(actual).filter(k => k !== 'id').forEach(k => {
      final[k] = !remoto ? actual[k] :
        cambiadas.includes(k) ? combinarValor(base[k], actual[k], remoto[k]) : remoto[k];
    });
  } else {
    // Sólo se mandan las columnas que cambiaron acá.
    cambiadas.forEach(k => {
      final[k] = remoto && k in remoto ? combinarValor(base[k], actual[k], remoto[k]) : actual[k];
    });
  }

  const resp = esSecretariaActual()
    ? await supabaseClient.rpc('guardar_paciente_recepcion', { p_id: p.id, p_datos: final })
    : await supabaseClient.from('pacientes').update(final).eq('id', p.id);
  if (resp.error) return { error: resp.error };

  // Lo combinado (por ejemplo, un pago que cargó otra persona) pasa a la pantalla.
  if (remoto) {
    const combinado = Object.assign({}, esSecretariaActual() ? remoto : mapPacienteHaciaDB(p, true), remoto, final);
    const desdeDB = mapPacienteDesdeDB(Object.assign({ id: p.id }, combinado));
    ['nombre', 'dni', 'tel', 'email', 'nac', 'obraSocial', 'ausencias', 'pagos', 'aceptaPromos'].forEach(k => { p[k] = desdeDB[k]; });
    if (!esSecretariaActual()) {
      p.obs = desdeDB.obs;
      p.odontograma = desdeDB.odontograma;
      // Tratamientos viejos combinados; los de la historia clínica (hcId) se vuelven a sumar.
      const deHC = (p.tratamientos || []).filter(t => t.hcId);
      p.tratamientos = typeof aplicarHistoriaClinica === 'function' ? (desdeDB.tratamientos || []) : deHC.concat(desdeDB.tratamientos || []);
      if (typeof aplicarHistoriaClinica === 'function') aplicarHistoriaClinica(p);
    }
  }
  return { error: null, firma: JSON.stringify(mapPacienteHaciaDB(p, true)) };
}

// true mientras hay un guardado en curso (la actualización automática espera).
let guardadoEnCurso = 0;

// ¿Hay algo en pantalla que todavía no se guardó?
function hayCambiosSinGuardar() {
  if (pacientes.some(p => ultimoGuardado.pacientes.get(p.id) !== JSON.stringify(mapPacienteHaciaDB(p, true)))) return true;
  if (turnos.some(t => ultimoGuardado.turnos.get(t.id) !== JSON.stringify(mapTurnoHaciaDB(t, true)))) return true;
  return ultimoGuardado.config !== JSON.stringify(mapConfigHaciaDB(config));
}

function save() {
  const correr = async () => {
    // Si justo se está trayendo lo nuevo de la base, espera a que termine.
    if (typeof syncPromesa !== 'undefined' && syncPromesa) await syncPromesa;
    guardadoEnCurso++;
    try { return await guardarEstadoActual(); } finally { guardadoEnCurso--; }
  };
  const operacion = saveQueue.then(correr, correr);
  saveQueue = operacion.catch(() => undefined);
  return operacion;
}

async function guardarEstadoActual() {
  const userId = userIdActual();
  if (!userId) {
    console.warn('save(): no hay usuario logueado, no se guarda nada.');
    return false;
  }

  // Sólo se envían las filas que cambiaron desde el último guardado, y
  // de cada una sólo las columnas que cambiaron: así dos personas que
  // trabajan a la vez no se pisan los datos (ver guardarPacienteCombinado).
  const tareas = [];
  const alConfirmar = [];

  pacientes.forEach((p) => {
    const firmaAnterior = ultimoGuardado.pacientes.get(p.id);
    if (firmaAnterior === JSON.stringify(mapPacienteHaciaDB(p, true))) return;
    const id = p.id;
    const tarea = guardarPacienteCombinado(p, firmaAnterior);
    tareas.push(tarea);
    alConfirmar.push(r => ultimoGuardado.pacientes.set(id, r.firma));
  });

  turnos.forEach((t) => {
    const completa = mapTurnoHaciaDB(t, true);
    const firma = JSON.stringify(completa);
    const firmaAnterior = ultimoGuardado.turnos.get(t.id);
    if (firmaAnterior === firma) return;
    const { id, ...todo } = completa;
    const base = firmaAnterior ? JSON.parse(firmaAnterior) : null;
    const fila = {};
    (base ? clavesCambiadas(base, completa) : Object.keys(todo)).forEach(k => { fila[k] = todo[k]; });
    if (!Object.keys(fila).length) {
      ultimoGuardado.turnos.set(id, firma);
      return;
    }
    tareas.push(supabaseClient.from('turnos').update(fila).eq('id', id));
    alConfirmar.push(() => ultimoGuardado.turnos.set(id, firma));
  });

  const filaConfig = mapConfigHaciaDB(config);
  const firmaConfig = JSON.stringify(filaConfig);
  if (ultimoGuardado.config !== firmaConfig) {
    tareas.push(supabaseClient.from('config').update(filaConfig).eq('user_id', userId));
    alConfirmar.push(() => { ultimoGuardado.config = firmaConfig; });
  }

  if (!tareas.length) return true;

  const resultados = await Promise.all(tareas);
  resultados.forEach((r, i) => { if (!r.error) alConfirmar[i](r); });
  const conError = resultados.find((r) => r.error);

  if (conError) {
    console.error('Error guardando en Supabase:', conError.error.message);
    if (typeof mostrarError === 'function') {
      mostrarError('No se pudo guardar. Revisá tu conexión e intentá de nuevo.');
    }
    return false;
  }
  return true;
}
