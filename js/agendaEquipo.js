// ==========================================
// AGENDA POR ODONTÓLOGA (equipo, etapa 3)
// ------------------------------------------
// Con migracion_agenda_equipo.sql cada turno puede decir con qué
// odontóloga es, cada una tiene su color y sus días y horarios, y la
// clínica tiene días bloqueados propios (feriados). Sin la migración, o
// con una sola odontóloga, la agenda se ve y funciona igual que antes.
// ==========================================

let agendaEquipoDisponible = false; // migración aplicada (version_equipo >= 3)
let profesionalesAgenda = [];       // [{ user_id, nombre, rol, activo, dias, desde, hasta, bloqueados }]
let bloqueadosClinica = [];         // [{ fecha, motivo }] de toda la clínica
let atiendeDisponible = false;      // migracion_atiende_pacientes.sql (version_equipo >= 4)

// Colores de cada profesional, en el orden en que se sumaron a la clínica.
const COLORES_PROFESIONAL = ['#0f766e', '#7c3aed', '#c2410c', '#be123c', '#1d4ed8', '#4d7c0f', '#a16207', '#0e7490'];

function limpiarAgendaEquipo() {
  agendaEquipoDisponible = false;
  atiendeDisponible = false;
  profesionalesAgenda = [];
  bloqueadosClinica = [];
  if (typeof filtroProfesionalMemoria !== 'undefined') filtroProfesionalMemoria = null;
}

// Se llama desde cargarEquipo() cuando la base ya tiene la etapa 3.
async function cargarAgendaEquipo() {
  limpiarAgendaEquipo();
  const { data, error } = await supabaseClient.rpc('equipo_agenda');
  if (error) {
    console.warn('Agenda por odontóloga no disponible:', error.message);
    return;
  }
  profesionalesAgenda = (data || []).map(p => ({
    user_id: p.user_id,
    nombre: normalizarTexto(p.nombre) || 'Profesional',
    rol: p.rol,
    activo: p.activo !== false,
    // Sin migracion_atiende_pacientes.sql no viene: todas atienden.
    atiende: p.atiende !== false,
    dias: Array.isArray(p.dias) ? p.dias.map(Number) : [1, 2, 3, 4, 5],
    desde: normalizarHora(p.desde || '09:00'),
    hasta: normalizarHora(p.hasta || '18:00'),
    bloqueados: Array.isArray(p.bloqueados) ? p.bloqueados : []
  }));
  bloqueadosClinica = consultorioActual && Array.isArray(consultorioActual.bloqueados) ? consultorioActual.bloqueados : [];
  agendaEquipoDisponible = true;
}

// Profesionales que hoy pueden recibir turnos (activos y que atienden).
function profesionalesActivos() {
  return profesionalesAgenda.filter(p => p.activo && p.atiende);
}

// Turno con un profesional que ya no recibe turnos (de baja o no atiende):
// se muestra con los "Sin asignar".
function turnoSinProfesionalVisible(t) {
  return !t.profesionalId || !profesionalesActivos().some(p => p.user_id === t.profesionalId);
}

// La agenda por profesional se usa si hay más de uno, o si el único que
// atiende es otra persona (por ejemplo, la administradora no atiende o es
// Recepción): así se usan los días y horarios de quien atiende.
function hayVariasProfesionales() {
  if (!agendaEquipoDisponible) return false;
  const activos = profesionalesActivos();
  return activos.length > 1 || (activos.length === 1 && activos[0].user_id !== userIdActual());
}

function profesionalPorId(id) {
  return id ? profesionalesAgenda.find(p => p.user_id === id) || null : null;
}

function colorProfesional(id) {
  const i = profesionalesAgenda.findIndex(p => p.user_id === id);
  return i === -1 ? '#64748b' : COLORES_PROFESIONAL[i % COLORES_PROFESIONAL.length];
}

function nombreProfesional(id) {
  const p = profesionalPorId(id);
  return p ? p.nombre : '';
}

// Nombre que va en los recordatorios: el de la odontóloga del turno o,
// si no tiene, el de siempre.
function nombreProfesionalTurno(t) {
  return (t && nombreProfesional(t.profesionalId)) || nombreProfesionalActual();
}

function soyProfesional() {
  const uid = userIdActual();
  return profesionalesActivos().some(p => p.user_id === uid);
}

// Odontóloga sugerida para un turno nuevo: la del filtro, la persona
// conectada si atiende, o la primera de la lista.
function profesionalPorDefecto() {
  const filtro = filtroProfesionalAgenda();
  if (profesionalesActivos().some(p => p.user_id === filtro)) return filtro;
  if (soyProfesional()) return userIdActual();
  const activas = profesionalesActivos();
  return activas.length ? activas[0].user_id : null;
}

// Turnos que pueden chocar con uno de esta profesional: los suyos y los
// que no tienen profesional asignada.
function turnosQueChocanCon(lista, profesionalId) {
  if (!hayVariasProfesionales() || !profesionalId) return lista;
  return lista.filter(t => !t.profesionalId || t.profesionalId === profesionalId);
}

// Días y horario de atención de una profesional (o los propios).
function horarioProfesional(id) {
  const p = profesionalPorId(id);
  if (p) return p;
  return { dias: config.dias, desde: config.desde, hasta: config.hasta, bloqueados: config.bloqueados };
}

function esBloqueadoClinica(ds) {
  return bloqueadosClinica.some(b => b.fecha === ds);
}

// ¿Ese día atiende esa profesional? (Sin profesional: el horario propio.)
function esLaborablePara(ds, profesionalId) {
  if (!hayVariasProfesionales() || !profesionalPorId(profesionalId)) return esHabilidado(ds);
  const h = horarioProfesional(profesionalId);
  const dia = parseDate(ds).getDay();
  return h.dias.includes(dia) && !esBloqueadoClinica(ds) && !h.bloqueados.some(b => b.fecha === ds);
}

// ------------------------------------------
// Filtro de la agenda ("Todas" / una odontóloga / "Sin asignar")
// ------------------------------------------

let filtroProfesionalMemoria = null;

function claveFiltroProfesional() {
  return 'consultorio-agenda-profesional-' + (userIdActual() || 'local');
}

function filtroProfesionalAgenda() {
  if (!hayVariasProfesionales()) return 'todas';
  if (filtroProfesionalMemoria === null) {
    try { filtroProfesionalMemoria = localStorage.getItem(claveFiltroProfesional()) || 'todas'; } catch (e) { filtroProfesionalMemoria = 'todas'; }
  }
  const valido = filtroProfesionalMemoria === 'todas' || filtroProfesionalMemoria === 'sin' || profesionalPorId(filtroProfesionalMemoria);
  return valido ? filtroProfesionalMemoria : 'todas';
}

function cambiarFiltroProfesional(valor) {
  filtroProfesionalMemoria = valor || 'todas';
  try { localStorage.setItem(claveFiltroProfesional(), filtroProfesionalMemoria); } catch (e) { /* sin almacenamiento local */ }
  // El mismo filtro vale para Agenda, Calendario y Alertas.
  renderAgenda();
  if (typeof renderCalendario === 'function') renderCalendario();
  if (typeof renderAlertas === 'function') renderAlertas();
}

function pasaFiltroProfesional(t) {
  const filtro = filtroProfesionalAgenda();
  if (filtro === 'todas') return true;
  if (filtro === 'sin') return turnoSinProfesionalVisible(t);
  return t.profesionalId === filtro;
}

// Selectores "Profesional" de Agenda, Calendario y Alertas.
const FILTROS_PROFESIONAL = [
  ['agenda-profesional-wrap', 'agenda-profesional'],
  ['cal-profesional-wrap', 'cal-profesional'],
  ['al-profesional-wrap', 'al-profesional']
];

function renderFiltroProfesional() {
  const visible = hayVariasProfesionales();
  const uid = userIdActual();
  const hayTurnosSinAsignar = visible && turnos.some(turnoSinProfesionalVisible);
  const opciones = visible ? '<option value="todas">Todos</option>' +
    profesionalesActivos().map(p => '<option value="' + escapeHtml(p.user_id) + '">' + escapeHtml(p.nombre) + (p.user_id === uid ? ' (vos)' : '') + '</option>').join('') +
    (hayTurnosSinAsignar ? '<option value="sin">Sin asignar</option>' : '') : '';
  FILTROS_PROFESIONAL.forEach(([wrapId, selId]) => {
    const wrap = document.getElementById(wrapId);
    const sel = document.getElementById(selId);
    if (!wrap || !sel) return;
    wrap.hidden = !visible;
    if (!visible) return;
    sel.innerHTML = opciones;
    sel.value = filtroProfesionalAgenda();
    if (sel.value !== filtroProfesionalAgenda()) sel.value = 'todas';
  });
}

// Turnos que pasan el filtro (sin agenda por profesional: todos).
function filtrarPorProfesional(lista) {
  return hayVariasProfesionales() ? lista.filter(pasaFiltroProfesional) : lista;
}

// ------------------------------------------
// Selector de odontóloga en el formulario del turno
// ------------------------------------------

function prepararProfesionalTurno(valor) {
  const fg = document.getElementById('fg-profesional');
  const sel = document.getElementById('f-profesional');
  if (!fg || !sel) return;
  fg.hidden = !hayVariasProfesionales();
  if (fg.hidden) {
    sel.innerHTML = '';
    return;
  }
  const opciones = profesionalesActivos().slice();
  // Un turno viejo de alguien dado de baja (o que ya no atiende) conserva su nombre.
  const actual = profesionalPorId(valor);
  const fuera = actual && !opciones.includes(actual);
  if (fuera) opciones.push(actual);
  sel.innerHTML = (valor ? '' : '<option value="">Sin asignar</option>') +
    opciones.map(p => '<option value="' + escapeHtml(p.user_id) + '">' + escapeHtml(p.nombre) +
      (p === actual && fuera ? (p.activo ? ' (no atiende)' : ' (de baja)') : '') + '</option>').join('');
  sel.value = valor || '';
}

// Valor elegido en el formulario (undefined = el campo no se usa).
function profesionalElegidoTurno() {
  const fg = document.getElementById('fg-profesional');
  const sel = document.getElementById('f-profesional');
  if (!fg || fg.hidden || !sel) return undefined;
  return sel.value || null;
}

// Chip con el color y el nombre, para las tarjetas de turno.
function chipProfesional(t) {
  if (!hayVariasProfesionales()) return '';
  if (!t.profesionalId) return '<span class="prof-chip prof-chip--sin">Sin asignar</span>';
  return '<span class="prof-chip" style="--prof:' + colorProfesional(t.profesionalId) + '"><i aria-hidden="true"></i>' + escapeHtml(nombreProfesional(t.profesionalId) || 'Profesional') + '</span>';
}

// ------------------------------------------
// Días bloqueados de la clínica (los edita la administradora)
// ------------------------------------------

function renderBloqueosClinica() {
  const wrap = document.getElementById('cfg-bloq-clinica-wrap');
  if (!wrap) return;
  wrap.hidden = !agendaEquipoDisponible;
  if (wrap.hidden) return;
  const admin = typeof esAdminEquipo === 'function' && esAdminEquipo();
  const form = document.getElementById('cfg-bloq-clinica-form');
  // display, no hidden: la clase fg-row le pone display:flex.
  if (form) form.style.display = admin ? '' : 'none';
  const lista = document.getElementById('cfg-bloq-clinica-lista');
  const ordenados = bloqueadosClinica.slice().sort((a, b) => a.fecha.localeCompare(b.fecha));
  lista.innerHTML = ordenados.length ?
    ordenados.map(b => '<div class="bloq-row"><span>' + fmtFecha(b.fecha) + (b.motivo ? ' — ' + escapeHtml(b.motivo) : '') + '</span>' +
      (admin ? '<button type="button" class="btn btn-del" style="font-size:11px;padding:3px 8px" onclick="quitarBloqueoClinica(\'' + b.fecha + '\')" aria-label="Quitar ' + fmtFecha(b.fecha) + '">✕</button>' : '') + '</div>').join('') :
    '<div style="font-size:13px;color:var(--text3);margin-bottom:8px">Sin días bloqueados para toda la clínica</div>';
}

async function guardarBloqueosClinica(nuevos) {
  if (!consultorioActual) return false;
  const { error } = await supabaseClient.from('consultorios').update({ bloqueados: nuevos }).eq('id', consultorioActual.id);
  if (error) {
    mostrarError('No se pudo guardar el día bloqueado. Revisá tu conexión e intentá de nuevo.');
    return false;
  }
  bloqueadosClinica = nuevos;
  consultorioActual.bloqueados = nuevos;
  renderBloqueosClinica();
  if (typeof renderAll === 'function') renderAll();
  return true;
}

async function agregarBloqueoClinica() {
  const fecha = document.getElementById('cfg-bloq-clinica-fecha').value;
  const motivo = normalizarTexto(document.getElementById('cfg-bloq-clinica-motivo').value);
  if (!fecha) {
    mostrarError('Elegí la fecha que querés bloquear.');
    return;
  }
  if (bloqueadosClinica.some(b => b.fecha === fecha)) {
    mostrarError('Ese día ya está bloqueado para la clínica.');
    return;
  }
  if (await guardarBloqueosClinica(bloqueadosClinica.concat([{ fecha, motivo }]))) {
    document.getElementById('cfg-bloq-clinica-fecha').value = '';
    document.getElementById('cfg-bloq-clinica-motivo').value = '';
    mostrarMensaje('Día bloqueado para toda la clínica.', 'success');
  }
}

async function quitarBloqueoClinica(fecha) {
  await guardarBloqueosClinica(bloqueadosClinica.filter(b => b.fecha !== fecha));
}

// Después de guardar la propia Configuración, la agenda usa el horario nuevo.
function sincronizarMiHorarioAgenda() {
  const p = profesionalPorId(userIdActual());
  if (!p) return;
  p.dias = config.dias.slice();
  p.desde = config.desde;
  p.hasta = config.hasta;
  p.bloqueados = config.bloqueados.slice();
  if (normalizarTexto(config.dra)) p.nombre = normalizarTexto(config.dra);
}

// ------------------------------------------
// "Atiendo pacientes" (sólo Administración, migracion_atiende_pacientes.sql)
// ------------------------------------------

function puedeElegirAtiendo() {
  // Sólo tiene sentido si hay alguien más en la clínica (si no, ¿quién atiende?).
  return atiendeDisponible && typeof miMembresia !== 'undefined' && !!miMembresia &&
    miMembresia.activo && miMembresia.rol === 'admin' &&
    (yoAtiendo() === false || profesionalesAgenda.some(p => p.user_id !== userIdActual() && p.activo));
}

function yoAtiendo() {
  const p = profesionalPorId(userIdActual());
  return !p || p.atiende !== false;
}

// Muestra la opción y oculta los horarios propios si no atiende.
function renderAtiendoConfig() {
  const wrap = document.getElementById('cfg-atiende-wrap');
  const check = document.getElementById('cfg-atiende');
  if (!wrap || !check) return;
  wrap.hidden = !puedeElegirAtiendo();
  check.checked = yoAtiendo();
  actualizarHorariosPropios();
}

function actualizarHorariosPropios() {
  const check = document.getElementById('cfg-atiende');
  const horarios = document.getElementById('cfg-horarios-propios');
  if (!horarios) return;
  horarios.hidden = puedeElegirAtiendo() && check && !check.checked;
}

// Guarda el cambio en la base. Devuelve false si no se pudo.
async function guardarAtiendo() {
  const check = document.getElementById('cfg-atiende');
  if (!puedeElegirAtiendo() || !check || check.checked === yoAtiendo()) return true;
  const { error } = await supabaseClient.rpc('cambiar_atiendo', { p_atiende: check.checked });
  if (error) {
    const texto = typeof textoPerfilesBase === 'function' ? textoPerfilesBase(error.message || '') : error.message;
    mostrarError(texto && !/fetch|network|JWT/i.test(texto) ? texto : 'No se pudo guardar si atendés pacientes. Probá de nuevo.');
    return false;
  }
  const yo = profesionalPorId(userIdActual());
  if (yo) yo.atiende = check.checked;
  // Si estaba filtrando por sí misma y ya no atiende, vuelve a "Todos".
  if (!check.checked && filtroProfesionalAgenda() === userIdActual()) cambiarFiltroProfesional('todas');
  return true;
}
