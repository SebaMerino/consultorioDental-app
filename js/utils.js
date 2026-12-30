// ==========================================
// CONSTANTES Y CONFIGURACIÓN DE FECHAS
// ==========================================

const hoy = new Date();
hoy.setHours(0, 0, 0, 0);

const hoyStr = fechaStr(hoy);

const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

const DIAS_SEMANA = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const DIASC = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];
const waIcon = '💬';
let toastTimer = null;

// ==========================================
// FUNCIONES UTILERAS (Utils)
// ==========================================

function mostrarMensaje(msg, tipo = 'success', timeout = 2500) {
  const container = document.getElementById('app-toast');
  if (!container) return;

  container.textContent = msg;
  container.className = `toast show ${tipo}`;

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    container.className = 'toast';
  }, timeout);
}

function mostrarError(msg) {
  mostrarMensaje(msg, 'error', 3500);
}

function normalizarTexto(valor) {
  return String(valor || '').trim().replace(/\s+/g, ' ');
}

function normalizarTelefono(valor) {
  return String(valor || '').replace(/\D/g, '').slice(0, 10);
}

// Teléfono para un link de wa.me: sólo dígitos, sin recortar el largo
// (puede venir con código de país). Evita que un valor raro guardado en
// la base rompa el atributo href.
function telWhatsApp(valor) {
  return String(valor || '').replace(/\D/g, '');
}

function normalizarDni(valor) {
  return String(valor || '').replace(/\D/g, '').slice(0, 8);
}

// Obras sociales y prepagas más comunes. Se ofrecen como sugerencias al
// escribir (lista "lista-obras-sociales") y sirven para corregir errores
// de tipeo: "SWISSMEDICALL" o "swiss medical" se guardan "SWISS MEDICAL".
// Igual se puede escribir cualquier otra obra social que no esté acá.
const OBRAS_SOCIALES = [
  'PARTICULAR', 'OSDE', 'SWISS MEDICAL', 'GALENO', 'MEDIFÉ', 'OMINT',
  'SANCOR SALUD', 'MEDICUS', 'ACCORD SALUD', 'PREVENCIÓN SALUD',
  'HOSPITAL ITALIANO', 'HOSPITAL ALEMÁN', 'AVALIAN', 'JERÁRQUICOS SALUD',
  'PAMI', 'IOMA', 'OSEP', 'IOSFA', 'OSECAC', 'OSPRERA', 'UNIÓN PERSONAL',
  'OSPEDYC', 'OSPE', 'OSPJN', 'OSFATUN', 'DOSUBA', 'OBSBA', 'OSPACA',
  'OSPIM', 'OSUTHGRA', 'OSPECON', 'INCLUIR SALUD'
];

// Sólo letras y números, sin tildes: "Swiss-Medical" -> "SWISSMEDICAL".
function compactarObraSocial(valor) {
  return String(valor || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// Cantidad de letras distintas entre dos palabras (distancia de edición).
function distanciaTexto(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 99;
  let anterior = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const actual = [i];
    for (let j = 1; j <= b.length; j++) {
      actual[j] = Math.min(anterior[j] + 1, actual[j - 1] + 1,
        anterior[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    anterior = actual;
  }
  return anterior[b.length];
}

function normalizarObraSocial(valor) {
  const texto = normalizarTexto(valor).toUpperCase();
  const compacto = compactarObraSocial(texto);
  if (!compacto) return texto;
  const exacta = OBRAS_SOCIALES.find(os => compactarObraSocial(os) === compacto);
  if (exacta) return exacta;
  // Error de tipeo chico, sólo en nombres largos (para no confundir
  // siglas cortas parecidas, como OSPE y OSDE).
  const tolerancia = compacto.length >= 10 ? 2 : (compacto.length >= 6 ? 1 : 0);
  if (!tolerancia) return texto;
  const parecida = OBRAS_SOCIALES.find(os => {
    const c = compactarObraSocial(os);
    return c.length >= 6 && distanciaTexto(compacto, c) <= tolerancia;
  });
  return parecida || texto;
}

// Llena la lista de sugerencias con las obras sociales comunes y las que
// ya se usaron en este consultorio (escritas de forma distinta a las de
// la lista, por ejemplo una obra social provincial).
function actualizarListaObrasSociales() {
  const lista = document.getElementById('lista-obras-sociales');
  if (!lista) return;
  const vistas = new Set(OBRAS_SOCIALES.map(compactarObraSocial));
  const propias = [];
  (typeof pacientes !== 'undefined' ? pacientes : []).forEach(p => {
    const nombre = normalizarTexto(p.obraSocial).toUpperCase();
    const clave = compactarObraSocial(nombre);
    if (clave && !vistas.has(clave)) { vistas.add(clave); propias.push(nombre); }
  });
  const opciones = OBRAS_SOCIALES.concat(propias.sort((a, b) => a.localeCompare(b, 'es')));
  lista.replaceChildren(...opciones.map(nombre => {
    const opcion = document.createElement('option');
    opcion.value = nombre;
    return opcion;
  }));
}

document.addEventListener('focusin', e => {
  if (e.target && e.target.getAttribute && e.target.getAttribute('list') === 'lista-obras-sociales') {
    actualizarListaObrasSociales();
  }
});

// Fecha de nacimiento: opcional, pero si se carga no puede ser futura
// ni anterior a 1900.
function validarFechaNacimiento(valor) {
  if (!valor) return true;
  return /^\d{4}-\d{2}-\d{2}$/.test(valor) && valor >= '1900-01-01' && valor <= fechaStr(new Date());
}

// Pone el máximo de hoy en los calendarios de fecha de nacimiento, para
// que no se puedan elegir días futuros.
function limitarFechasNacimiento() {
  const hoyTexto = fechaStr(new Date());
  document.querySelectorAll('#np-nac, #tn-nac, #edit-nac').forEach(input => { input.max = hoyTexto; });
}

document.addEventListener('focusin', e => {
  if (e.target && ['np-nac', 'tn-nac', 'edit-nac'].includes(e.target.id)) limitarFechasNacimiento();
});
document.addEventListener('DOMContentLoaded', limitarFechasNacimiento);

// Nombre de la odontóloga del turno (agenda por odontóloga) o el de siempre.
function profesionalDelTurno(t) {
  return typeof nombreProfesionalTurno === 'function' ? nombreProfesionalTurno(t) : nombreProfesionalActual();
}

// Nombre que ven los pacientes: el escrito en Configuración ("Tu nombre")
// y, si está vacío, el de la cuenta o el email.
function nombreProfesionalActual() {
  const user = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
  const nombreConfigurado = typeof config !== 'undefined' ? normalizarTexto(config.dra) : '';
  if (nombreConfigurado) return nombreConfigurado;

  const nombreRegistrado = user && user.user_metadata ? normalizarTexto(user.user_metadata.full_name) : '';
  return nombreRegistrado || (user ? user.email : 'Consultorio Dental');
}

function validarTelefono(valor) {
  const v = normalizarTelefono(valor);
  return v.length === 10;
}

function limpiarErroEnCampo(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('input-error');
}

function limpiarErroEnFormulario(ids) {
  ids.forEach(limpiarErroEnCampo);
}

function marcarCampoInvalido(id) {
  const el = document.getElementById(id);
  if (el) {
    el.classList.add('input-error');
    el.focus();
  }
}

function setBtnLoading(id, label = 'Guardando...') {
  const btn = document.getElementById(id);
  if (!btn) return;

  btn.dataset.originalText = btn.textContent;
  btn.textContent = label;
  btn.disabled = true;
  btn.classList.add('is-loading');
}

function quitarBtnLoading(id) {
  const btn = document.getElementById(id);
  if (!btn) return;

  btn.textContent = btn.dataset.originalText || btn.textContent;
  btn.disabled = false;
  btn.classList.remove('is-loading');
}

function fechaStr(d) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0')
  ].join('-');
}

function parseDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function diffD(s) {
  return Math.round((parseDate(s) - hoy) / 86400000);
}

function initials(n) {
  return n.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
}

// ==========================================
// RECURSOS VISUALES (íconos, avatares, estados vacíos)
// Sólo generan HTML de presentación: no tocan datos.
// ==========================================

const ICONS = {
  chevronLeft: '<path d="m15 18-6-6 6-6"/>',
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M8 3v4M16 3v4M3.5 10h17"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  checkCircle: '<circle cx="12" cy="12" r="8.5"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>',
  message: '<path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 20.5l1.6-5.2A8.5 8.5 0 1 1 21 11.5Z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m3.5 7 8.5 6 8.5-6"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  userX: '<path d="M15 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 3 18.5V20"/><circle cx="9" cy="8" r="3.5"/><path d="m17 8 4 4M21 8l-4 4"/>',
  users: '<path d="M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20"/><circle cx="10" cy="8" r="3.5"/><path d="M17 4.8a3.5 3.5 0 0 1 0 6.4M20.5 20v-1.5a3.5 3.5 0 0 0-2.5-3.35"/>',
  reschedule: '<path d="M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.5 6.2L3 16M3 21v-5h5"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>',
  repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2Z"/>',
  idCard: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="9" cy="11" r="2"/><path d="M6 16c.6-1.3 1.7-2 3-2s2.4.7 3 2M14 10h4M14 14h3"/>',
  shield: '<path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6Z"/><path d="M12 9v6M9 12h6"/>',
  cake: '<path d="M4 21h16M5 21v-7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v7M5 16c1.5 1 3 1 4.5 0s3-1 4.5 0 3 1 4.5 0M12 12V8M12 5.5v-.01"/>',
  clipboard: '<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3"/>',
  stethoscope: '<path d="M5 3v5a5 5 0 0 0 10 0V3M5 3H3.5M15 3h1.5"/><path d="M10 13v2a5 5 0 0 0 10 0v-2"/><circle cx="20" cy="11" r="2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18M16 15h2"/>',
  trendUp: '<path d="m3 17 6-6 4 4 8-8M14 7h7v7"/>',
  trendDown: '<path d="m3 7 6 6 4-4 8 8M14 17h7v-7"/>',
  minus: '<path d="M5 12h14"/>',
  crown: '<path d="m3 8 4.5 4L12 5l4.5 7L21 8l-2 11H5Z"/>',
  dot: '<circle cx="12" cy="12" r="5" fill="currentColor" stroke="none"/>',
  sparkles: '<path d="M12 3l1.8 4.7 4.7 1.8-4.7 1.8L12 16l-1.8-4.7-4.7-1.8 4.7-1.8Z"/><path d="M19 15l.7 1.8 1.8.7-1.8.7L19 20l-.7-1.8-1.8-.7 1.8-.7Z"/>',
  tooth: '<path d="M7 3c2 0 3 1 5 1s3-1 5-1c2.5 0 4 2 4 4.5 0 3-2 5.5-3 8-.8 2-1.2 5.5-2.6 5.5-1.6 0-1.2-6-3.4-6s-1.8 6-3.4 6C7.2 21 6.8 17.5 6 15.5c-1-2.5-3-5-3-8C3 5 4.5 3 7 3Z"/>'
};

function icon(nombre, clase) {
  const path = ICONS[nombre];
  if (!path) return '';
  return '<svg class="ico' + (clase ? ' ' + clase : '') + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + path + '</svg>';
}

// Color pastel estable por paciente: el mismo nombre siempre da el mismo tono.
function avatarTone(nombre) {
  const s = String(nombre || '').trim().toLowerCase();
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return 'tone-' + (h % 8);
}

// Estado vacío ilustrado (SVG inline, usa los colores del tema activo).
function emptyState(ico, titulo, texto) {
  const glyph = ICONS[ico] || ICONS.sparkles;
  const ilus = '<svg class="empty-illus" viewBox="0 0 120 90" aria-hidden="true" focusable="false">' +
    '<ellipse cx="60" cy="80" rx="38" ry="5" fill="var(--border-subtle)"/>' +
    '<circle cx="60" cy="42" r="34" fill="var(--accent-soft)"/>' +
    '<rect x="34" y="22" width="52" height="44" rx="10" fill="var(--bg-surface)" stroke="var(--border-strong)" stroke-width="1.5"/>' +
    '<rect x="34" y="22" width="52" height="10" rx="5" fill="var(--brand-100)"/>' +
    '<g transform="translate(48 35) scale(1)" fill="none" stroke="var(--accent)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + glyph + '</g>' +
    '<circle cx="94" cy="20" r="3" fill="var(--sage-300)"/><circle cx="22" cy="54" r="2.5" fill="var(--brand-300)"/>' +
    '<path d="M97 52l1.2 3 3 1.2-3 1.2-1.2 3-1.2-3-3-1.2 3-1.2Z" fill="var(--warn-solid)" opacity=".7"/>' +
    '</svg>';
  return '<div class="empty">' + ilus +
    '<div class="empty-title">' + escapeHtml(titulo) + '</div>' +
    (texto ? '<div class="empty-text">' + escapeHtml(texto) + '</div>' : '') +
    '</div>';
}

function fmtFecha(s) {
  return parseDate(s).toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

function fmtMonto(n) {
  return '$' + Number(n).toLocaleString('es-AR');
}

function formatearMontoInput(valor) {
  const digitos = String(valor || '').replace(/\D/g, '');
  return digitos ? Number(digitos).toLocaleString('es-AR') : '';
}

function parseMonto(valor) {
  const digitos = String(valor || '').replace(/\D/g, '');
  return digitos ? Number(digitos) : NaN;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function esBloqueado(ds) {
  // Días bloqueados propios y, con la agenda por odontóloga, los de toda la clínica.
  if (typeof esBloqueadoClinica === 'function' && esBloqueadoClinica(ds)) return true;
  return config.bloqueados.some(b => b.fecha === ds);
}

function esHabilidado(ds) {
  const d = parseDate(ds);
  return config.dias.includes(d.getDay()) && !esBloqueado(ds);
}

function buscarTurnoEnHorario(turnosActuales, fecha, hora, excluirId) {
  return turnosActuales.find(t =>
    t.id !== excluirId && t.fecha === fecha && t.hora === hora && t.estado === 'activo'
  );
}

// Minutos que ocupa un turno (30 si no tiene duración guardada).
function duracionTurno(t) {
  return Number(t && t.duracion) || 30;
}

function minutosDeHora(hora) {
  const [h, m] = String(hora || '0:0').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function horaDeMinutos(min) {
  return String(Math.floor(min / 60) % 24).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');
}

// Turno activo que se pisa en parte con [hora, hora + duracion) ese día.
function buscarTurnoSuperpuesto(turnosActuales, fecha, hora, duracion, excluirId) {
  const ini = minutosDeHora(hora);
  const fin = ini + (Number(duracion) || 30);
  return turnosActuales.find(t => {
    if (t.id === excluirId || t.fecha !== fecha || t.estado !== 'activo') return false;
    const tIni = minutosDeHora(t.hora);
    return tIni < fin && tIni + duracionTurno(t) > ini;
  });
}

function textoSuperposicion(t) {
  const pac = typeof pacientes !== 'undefined' ? pacientes.find(p => p.id === t.pacId) : null;
  return (pac ? pac.nombre : 'otro paciente') + ' (' + t.hora + ' a ' + horaDeMinutos(minutosDeHora(t.hora) + duracionTurno(t)) + ' hs)';
}

function validarDni(valor) {
  const v = normalizarDni(valor);
  return v.length >= 7 && v.length <= 8;
}

function normalizarEmail(valor) {
  return String(valor || '').trim().toLowerCase();
}

function validarEmailOpcional(valor) {
  const email = normalizarEmail(valor);
  return !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function textoRecordatorioTurno(t, paciente) {
  const nombre = paciente ? paciente.nombre : 'Paciente';
  const fechaLinda = parseDate(t.fecha).toLocaleDateString('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).replace(', ', ' ');

  return '¡Hola, ' + nombre + '! Te recordamos tu turno con ' + profesionalDelTurno(t) + ', el ' + fechaLinda + ' a las ' + t.hora + ' hs. Por favor, respondé SI para confirmar tu turno o NO para cancelarlo. ¡Gracias!';
}

function linkWhatsAppTurno(t, tipo = 'recordatorio') {
  const paciente = pacientes.find(p => p.id === t.pacId);
  const texto = tipo === 'confirmar'
    ? '¡Hola, ' + (paciente ? paciente.nombre : 'Paciente') + '! Confirmá tu turno con ' + profesionalDelTurno(t) + ' para el ' + parseDate(t.fecha).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(', ', ' ') + ' a las ' + t.hora + ' hs. Respondé SI para confirmar. ¡Gracias!'
    : textoRecordatorioTurno(t, paciente);

  return 'https://wa.me/' + (telWhatsApp(t.tel) || '5490000000000') + '?text=' + encodeURIComponent(texto);
}

function linkEmailTurno(t) {
  const paciente = pacientes.find(p => p.id === t.pacId);
  if (!paciente || !validarEmailOpcional(paciente.email) || !paciente.email) return '';
  // Si están cargadas las plantillas de email (emails.js), se usan.
  if (typeof emailRecordatorio === 'function') return linkGmail(emailRecordatorio(t, paciente));

  const fecha = parseDate(t.fecha).toLocaleDateString('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
  const asunto = 'Recordatorio de turno odontológico';
  const cuerpo = 'Hola ' + paciente.nombre + ',\n\nTe recordamos tu turno con ' +
    profesionalDelTurno(t) + ' para el ' + fecha + ' a las ' + t.hora +
    ' hs.\n\nSi necesitás reprogramar, comunicate con el consultorio.\n\n¡Te esperamos!';
  const parametros = new URLSearchParams({
    view: 'cm',
    fs: '1',
    to: paciente.email,
    su: asunto,
    body: cuerpo
  });
  return 'https://mail.google.com/mail/?' + parametros.toString();
}