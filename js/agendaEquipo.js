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

// Colores de cada profesional, en el orden en que se sumaron a la clínica.
const COLORES_PROFESIONAL = ['#0f766e', '#7c3aed', '#c2410c', '#be123c', '#1d4ed8', '#4d7c0f', '#a16207', '#0e7490'];

function limpiarAgendaEquipo() {
  agendaEquipoDisponible = false;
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
    dias: Array.isArray(p.dias) ? p.dias.map(Number) : [1, 2, 3, 4, 5],
    desde: normalizarHora(p.desde || '09:00'),
    hasta: normalizarHora(p.hasta || '18:00'),
    bloqueados: Array.isArray(p.bloqueados) ? p.bloqueados : []
  }));
  bloqueadosClinica = consultorioActual && Array.isArray(consultorioActual.bloqueados) ? consultorioActual.bloqueados : [];
  agendaEquipoDisponible = true;
}

// Profesionales que hoy pueden recibir turnos.
function profesionalesActivos() {
  return profesionalesAgenda.filter(p => p.activo);
}

// La agenda por odontóloga sólo se muestra si hay más de una.
function hayVariasProfesionales() {
  return agendaEquipoDisponible && profesionalesActivos().length > 1;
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
  if (profesionalPorId(filtro) && profesionalPorId(filtro).activo) return filtro;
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
  renderAgenda();
}

function pasaFiltroProfesional(t) {
  const filtro = filtroProfesionalAgenda();
  if (filtro === 'todas') return true;
  if (filtro === 'sin') return !t.profesionalId;
  return t.profesionalId === filtro;
}

function renderFiltroProfesional() {
  const wrap = document.getElementById('agenda-profesional-wrap');
  const sel = document.getElementById('agenda-profesional');
  if (!wrap || !sel) return;
  const visible = hayVariasProfesionales();
  wrap.hidden = !visible;
  if (!visible) return;
  const uid = userIdActual();
  const hayTurnosSinAsignar = turnos.some(t => !t.profesionalId);
  sel.innerHTML = '<option value="todas">Todos</option>' +
    profesionalesActivos().map(p => '<option value="' + escapeHtml(p.user_id) + '">' + escapeHtml(p.nombre) + (p.user_id === uid ? ' (vos)' : '') + '</option>').join('') +
    (hayTurnosSinAsignar ? '<option value="sin">Sin asignar</option>' : '');
  sel.value = filtroProfesionalAgenda();
  if (sel.value !== filtroProfesionalAgenda()) sel.value = 'todas';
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
  // Un turno viejo de alguien dado de baja conserva su nombre.
  const actual = profesionalPorId(valor);
  if (actual && !actual.activo) opciones.push(actual);
  sel.innerHTML = (valor ? '' : '<option value="">Sin asignar</option>') +
    opciones.map(p => '<option value="' + escapeHtml(p.user_id) + '">' + escapeHtml(p.nombre) + (p.activo ? '' : ' (de baja)') + '</option>').join('');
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
