// ==========================================
// EQUIPO DE LA CLÍNICA (varios usuarios por consultorio)
// ==========================================
// Usa las tablas de supabase/migracion_equipo.sql. Si la migración
// todavía no se aplicó, equipoDisponible queda en false y la app
// funciona exactamente como antes (una cuenta = un consultorio).
//
// Perfiles:
//   admin       Administradora: todo, más invitar/dar de baja personas.
//   odontologa  Odontóloga: agenda, pacientes e historia clínica.
//   secretaria  Agenda, datos de contacto y cobros, sin datos clínicos
//               (requiere migracion_secretaria.sql).

let equipoDisponible = false;
let miMembresia = null;
let miembrosEquipo = [];
let consultorioActual = null;
let invitacionesEquipo = [];
// true cuando se aplicó migracion_secretaria.sql (perfil secretaria).
let secretariaDisponible = false;

const ROLES_EQUIPO = {
  admin: 'Administración',
  odontologa: 'Profesional',
  secretaria: 'Recepción'
};

function limpiarEquipoEnMemoria() {
  equipoDisponible = false;
  miMembresia = null;
  miembrosEquipo = [];
  consultorioActual = null;
  invitacionesEquipo = [];
  secretariaDisponible = false;
  if (typeof limpiarAgendaEquipo === 'function') limpiarAgendaEquipo();
}

// true si la persona conectada tiene perfil secretaria.
function esSecretariaEquipo() {
  return !!(equipoDisponible && miMembresia && miMembresia.activo && miMembresia.rol === 'secretaria');
}

// true si la persona conectada es administradora (o si todavía no hay
// equipos: en ese caso la dueña de la cuenta lo puede todo, como antes).
function esAdminEquipo() {
  if (!equipoDisponible) return true;
  return !!(miMembresia && miMembresia.activo && miMembresia.rol === 'admin');
}

// true si la persona fue dada de baja de su clínica.
function accesoDadoDeBaja() {
  return equipoDisponible && !(miMembresia && miMembresia.activo);
}

function invitacionVigente(inv) {
  return !inv.usada_por && new Date(inv.vence).getTime() > Date.now();
}

async function cargarEquipo() {
  limpiarEquipoEnMemoria();
  const uid = userIdActual();
  if (!uid) return;

  const { data, error } = await supabaseClient.from('miembros').select('*').order('created_at', { ascending: true });
  if (error) {
    // Lo más común: migracion_equipo.sql todavía no se aplicó.
    console.warn('Equipo no disponible:', error.message);
    return;
  }
  equipoDisponible = true;
  miMembresia = (data || []).find(m => m.user_id === uid) || null;
  if (!miMembresia || !miMembresia.activo) return;

  miembrosEquipo = (data || []).filter(m => m.consultorio_id === miMembresia.consultorio_id);
  const consultorio = await supabaseClient.from('consultorios').select('*').maybeSingle();
  consultorioActual = consultorio.error ? null : consultorio.data;

  const version = await supabaseClient.rpc('version_equipo');
  secretariaDisponible = !version.error && Number(version.data) >= 2;
  // Etapa 3 (migracion_agenda_equipo.sql): agenda por odontóloga.
  if (!version.error && Number(version.data) >= 3 && typeof cargarAgendaEquipo === 'function') {
    await cargarAgendaEquipo();
    // migracion_atiende_pacientes.sql: "Atiendo pacientes: sí / no".
    atiendeDisponible = Number(version.data) >= 4;
  }

  if (miMembresia.rol === 'admin') {
    const inv = await supabaseClient.from('invitaciones').select('*').order('created_at', { ascending: true });
    invitacionesEquipo = inv.error ? [] : (inv.data || []).filter(invitacionVigente);
  }
}

// Muestra u oculta lo que depende del perfil, y el aviso de baja.
function aplicarPermisosEquipo() {
  // Con perfil secretaria se ocultan las partes clínicas y los ingresos
  // (clase "oculto-secretaria" en index.html y en las fichas). La base
  // igual se lo bloquea: esto sólo evita mostrar pantallas vacías.
  document.body.classList.toggle('rol-secretaria', esSecretariaEquipo());
  const copia = document.getElementById('cfg-copia-wrap');
  if (copia) copia.hidden = !esAdminEquipo();

  const avisoExistente = document.getElementById('aviso-baja-equipo');
  if (!accesoDadoDeBaja()) {
    if (avisoExistente) avisoExistente.remove();
    return;
  }
  if (avisoExistente) return;
  const main = document.getElementById('app-main-content');
  if (!main) return;
  const aviso = document.createElement('div');
  aviso.id = 'aviso-baja-equipo';
  aviso.className = 'aviso-baja-equipo';
  aviso.setAttribute('role', 'alert');
  aviso.innerHTML = icon('alert') + '<div><strong>Tu acceso a la clínica fue dado de baja.</strong> ' +
    'Ya no podés ver ni cargar pacientes ni turnos. Si creés que es un error, hablá con Administración de la clínica.</div>';
  main.prepend(aviso);
}

// ------------------------------------------
// Pantalla "Equipo"
// ------------------------------------------

// La sección "Clínica" (barra lateral en la PC; en el celular, desde
// Mi configuración → Clínica y equipo).
function irAClinica() {
  cerrarModal('m-horarios');
  goTab('clinica');
}

// Se mantiene por compatibilidad: antes abría la ventana del equipo.
function abrirEquipo() {
  irAClinica();
}

async function renderClinica() {
  const cont = document.getElementById('eq-contenido');
  if (cont && !cont.innerHTML) cont.innerHTML = '<div class="empty" role="status">Cargando equipo…</div>';
  // Muestra enseguida lo que ya está cargado y después lo actualiza.
  renderEquipo();
  if (typeof renderBloqueosClinica === 'function') renderBloqueosClinica();
  await cargarEquipo();
  aplicarPermisosEquipo();
  renderEquipo();
  if (typeof renderBloqueosClinica === 'function') renderBloqueosClinica();
}

function textoVence(fechaIso) {
  const dias = Math.ceil((new Date(fechaIso).getTime() - Date.now()) / 86400000);
  return dias <= 1 ? 'vence hoy' : 'vence en ' + dias + ' días';
}

function htmlMiembro(m, soyAdmin) {
  const uid = userIdActual();
  const soyYo = m.user_id === uid;
  const nombre = m.nombre || m.email || 'Sin nombre';
  let acciones = '';
  if (soyAdmin && !soyYo && m.activo) {
    acciones = '<div class="eq-acciones">' +
      '<label class="visually-hidden" for="eq-rol-' + escapeHtml(m.user_id) + '">Perfil de ' + escapeHtml(nombre) + '</label>' +
      '<select id="eq-rol-' + escapeHtml(m.user_id) + '" class="form-input eq-rol-select" data-user="' + escapeHtml(m.user_id) + '" onchange="cambiarRolEquipo(this.dataset.user, this.value)">' +
        '<option value="odontologa"' + (m.rol === 'odontologa' ? ' selected' : '') + '>Profesional</option>' +
        '<option value="admin"' + (m.rol === 'admin' ? ' selected' : '') + '>Administración</option>' +
        (secretariaDisponible || m.rol === 'secretaria' ? '<option value="secretaria"' + (m.rol === 'secretaria' ? ' selected' : '') + '>Recepción</option>' : '') +
      '</select>' +
      '<button type="button" class="btn btn-ghost eq-quitar" data-user="' + escapeHtml(m.user_id) + '" onclick="quitarMiembroEquipo(this.dataset.user)">Dar de baja</button>' +
      '</div>';
  }
  return '<li class="eq-item' + (m.activo ? '' : ' is-baja') + '">' +
    '<div class="eq-info">' +
      '<div class="eq-nombre">' + escapeHtml(nombre) + (soyYo ? ' <span class="badge b-neutral">Vos</span>' : '') + '</div>' +
      (m.email && m.email !== nombre ? '<div class="eq-email">' + escapeHtml(m.email) + '</div>' : '') +
    '</div>' +
    '<span class="badge ' + (m.activo ? (m.rol === 'admin' ? 'b-info' : 'b-ok') : 'b-neutral') + '">' +
      escapeHtml(m.activo ? (ROLES_EQUIPO[m.rol] || m.rol) : 'De baja') + '</span>' +
    acciones +
    '</li>';
}

function renderEquipo() {
  const cont = document.getElementById('eq-contenido');
  if (!cont) return;

  if (!equipoDisponible) {
    cont.innerHTML = emptyState('users', 'Equipo todavía no disponible',
      'Para sumar personas a tu clínica hay que aplicar supabase/migracion_equipo.sql en Supabase.');
    return;
  }
  if (accesoDadoDeBaja()) {
    cont.innerHTML = emptyState('alert', 'Tu acceso fue dado de baja', 'Si Administración te pasó un código nuevo, escribilo acá abajo.') +
      htmlUnirseConCodigo();
    return;
  }

  const soyAdmin = esAdminEquipo();
  const activos = miembrosEquipo.filter(m => m.activo);
  const deBaja = miembrosEquipo.filter(m => !m.activo);
  let html = '';

  // Nombre de la clínica
  const nombreClinica = consultorioActual ? consultorioActual.nombre : '';
  if (soyAdmin) {
    html += '<div class="sec" style="margin-top:0">Nombre de la clínica</div>' +
      '<div class="eq-fila">' +
        '<input id="eq-nombre-clinica" class="form-input" type="text" maxlength="80" aria-label="Nombre de la clínica" value="' + escapeHtml(nombreClinica) + '">' +
        '<button type="button" class="btn btn-secondary" id="btn-eq-nombre" onclick="guardarNombreClinica()">Guardar</button>' +
      '</div>';
  } else {
    html += '<div class="sec" style="margin-top:0">Clínica</div><p class="eq-clinica">' + escapeHtml(nombreClinica || 'Tu clínica') + '</p>';
  }

  // Personas
  html += '<div class="sec">Personas (' + activos.length + ')</div>' +
    '<ul class="eq-lista">' + activos.map(m => htmlMiembro(m, soyAdmin)).join('') + '</ul>';
  if (deBaja.length && soyAdmin) {
    html += '<details class="eq-bajas"><summary>De baja (' + deBaja.length + ')</summary>' +
      '<ul class="eq-lista">' + deBaja.map(m => htmlMiembro(m, soyAdmin)).join('') + '</ul>' +
      '<p class="fg-help">Lo que cargaron (pacientes, turnos e historia clínica) sigue en la clínica.</p></details>';
  }

  // Invitar
  if (soyAdmin) {
    html += '<div class="sec">Invitar a alguien</div>' +
      '<p class="fg-help" style="margin:0 0 10px">Generá un código y pasáselo a la persona. Entra con su propia cuenta, va a la sección Clínica (en el celular: Mi configuración → Clínica y equipo) y escribe el código. Cada código sirve una sola vez y vence a los 7 días.</p>' +
      '<div class="eq-fila">' +
        '<label class="visually-hidden" for="eq-rol-nuevo">Perfil de la persona invitada</label>' +
        '<select id="eq-rol-nuevo" class="form-input">' +
          '<option value="odontologa">Profesional (atiende pacientes)</option>' +
          '<option value="admin">Administración</option>' +
          (secretariaDisponible
            ? '<option value="secretaria">Recepción (agenda, contactos y cobros; sin datos clínicos)</option>'
            : '<option value="secretaria" disabled>Recepción (hay que aplicar migracion_secretaria.sql)</option>') +
        '</select>' +
        '<button type="button" class="btn btn-green" id="btn-eq-invitar" onclick="crearInvitacionEquipo()">' + icon('users') + 'Generar código</button>' +
      '</div>';
    if (invitacionesEquipo.length) {
      html += '<ul class="eq-lista eq-codigos">' + invitacionesEquipo.map(inv =>
        '<li class="eq-item">' +
          '<div class="eq-info"><div class="eq-codigo num">' + escapeHtml(formatearCodigo(inv.codigo)) + '</div>' +
          '<div class="eq-email">' + escapeHtml(ROLES_EQUIPO[inv.rol] || inv.rol) + ' · ' + escapeHtml(textoVence(inv.vence)) + '</div></div>' +
          '<div class="eq-acciones">' +
            '<button type="button" class="btn btn-ghost" data-codigo="' + escapeHtml(inv.codigo) + '" onclick="copiarCodigoEquipo(this.dataset.codigo)">Copiar</button>' +
            '<button type="button" class="btn btn-ghost eq-quitar" data-codigo="' + escapeHtml(inv.codigo) + '" onclick="cancelarInvitacionEquipo(this.dataset.codigo)">Cancelar</button>' +
          '</div>' +
        '</li>').join('') + '</ul>';
    }
  }

  // Sumarse con un código: sólo si está sola en su consultorio.
  if (activos.length === 1 && deBaja.length === 0) html += htmlUnirseConCodigo();

  cont.innerHTML = html;
}

function htmlUnirseConCodigo() {
  return '<div class="sec">¿Te invitaron a una clínica?</div>' +
    '<p class="fg-help" style="margin:0 0 10px">Escribí el código que te pasó Administración. Sólo se puede si todavía no cargaste pacientes ni turnos en esta cuenta.</p>' +
    '<div class="eq-fila">' +
      '<input id="eq-codigo" class="form-input num" type="text" maxlength="12" autocomplete="off" autocapitalize="characters" placeholder="Ej: ABCD-2345" aria-label="Código de invitación">' +
      '<button type="button" class="btn btn-secondary" id="btn-eq-unirme" onclick="unirseConCodigo()">Unirme</button>' +
    '</div>';
}

function formatearCodigo(codigo) {
  const c = String(codigo || '');
  return c.length === 8 ? c.slice(0, 4) + '-' + c.slice(4) : c;
}

// Los errores de las funciones de la base vienen con el texto pensado
// para la usuaria (ver migracion_equipo.sql).
function mensajeErrorEquipo(error, porDefecto) {
  const texto = error && error.message ? String(error.message) : '';
  return texto && !/fetch|network|JWT|permission denied/i.test(texto) ? textoPerfilesBase(texto) : porDefecto;
}

// La base escribe los perfiles con los nombres viejos ("la administradora"):
// se muestran con los nombres actuales sin tener que tocar la base.
function textoPerfilesBase(texto) {
  return String(texto)
    .replace(/al menos una administradora/gi, 'al menos una persona en Administración')
    .replace(/la administradora/gi, 'Administración')
}

async function ejecutarAccionEquipo(botonId, accion) {
  const boton = botonId ? document.getElementById(botonId) : null;
  if (boton) boton.disabled = true;
  try {
    return await accion();
  } finally {
    if (boton && boton.isConnected) boton.disabled = false;
  }
}

async function guardarNombreClinica() {
  const input = document.getElementById('eq-nombre-clinica');
  const nombre = normalizarTexto(input ? input.value : '');
  if (!nombre) {
    mostrarError('Escribí el nombre de la clínica.');
    marcarCampoInvalido('eq-nombre-clinica');
    return;
  }
  await ejecutarAccionEquipo('btn-eq-nombre', async () => {
    const { error } = await supabaseClient.from('consultorios').update({ nombre }).eq('id', miMembresia.consultorio_id);
    if (error) return mostrarError(mensajeErrorEquipo(error, 'No se pudo guardar el nombre. Revisá tu conexión.'));
    if (consultorioActual) consultorioActual.nombre = nombre;
    mostrarMensaje('Nombre de la clínica guardado.', 'success');
  });
}

async function crearInvitacionEquipo() {
  const rol = (document.getElementById('eq-rol-nuevo') || {}).value || 'odontologa';
  await ejecutarAccionEquipo('btn-eq-invitar', async () => {
    const { data, error } = await supabaseClient.rpc('crear_invitacion', { p_rol: rol });
    if (error || !data) return mostrarError(mensajeErrorEquipo(error, 'No se pudo generar el código. Revisá tu conexión.'));
    await cargarEquipo();
    renderEquipo();
    mostrarMensaje('Código ' + formatearCodigo(data) + ' generado. Pasáselo a la persona que querés sumar.', 'success');
  });
}

async function copiarCodigoEquipo(codigo) {
  const texto = formatearCodigo(codigo);
  try {
    await navigator.clipboard.writeText(texto);
    mostrarMensaje('Código ' + texto + ' copiado.', 'success');
  } catch (e) {
    mostrarError('No se pudo copiar. El código es ' + texto + '.');
  }
}

async function cancelarInvitacionEquipo(codigo) {
  if (!confirm('¿Cancelar el código ' + formatearCodigo(codigo) + '? Ya no se va a poder usar.')) return;
  const { error } = await supabaseClient.from('invitaciones').delete().eq('codigo', codigo);
  if (error) return mostrarError(mensajeErrorEquipo(error, 'No se pudo cancelar el código. Revisá tu conexión.'));
  await cargarEquipo();
  renderEquipo();
  mostrarMensaje('Código cancelado.', 'success');
}

function nombreDeMiembro(userId) {
  const m = miembrosEquipo.find(x => x.user_id === userId);
  return m ? (m.nombre || m.email || 'esta persona') : 'esta persona';
}

async function quitarMiembroEquipo(userId) {
  const nombre = nombreDeMiembro(userId);
  if (!confirm('¿Dar de baja a ' + nombre + '?\n\nYa no va a poder entrar a los datos de la clínica. Todo lo que cargó (pacientes, turnos e historia clínica) queda en la clínica.')) return;
  const { error } = await supabaseClient.rpc('quitar_miembro', { p_user_id: userId });
  if (error) return mostrarError(mensajeErrorEquipo(error, 'No se pudo dar de baja. Revisá tu conexión.'));
  await cargarEquipo();
  renderEquipo();
  mostrarMensaje(nombre + ' ya no tiene acceso a la clínica.', 'success');
}

async function cambiarRolEquipo(userId, rol) {
  const nombre = nombreDeMiembro(userId);
  const { error } = await supabaseClient.rpc('cambiar_rol_miembro', { p_user_id: userId, p_rol: rol });
  if (error) mostrarError(mensajeErrorEquipo(error, 'No se pudo cambiar el perfil. Revisá tu conexión.'));
  else mostrarMensaje(nombre + ' ahora tiene el perfil ' + (ROLES_EQUIPO[rol] || rol) + '.', 'success');
  await cargarEquipo();
  renderEquipo();
}

async function unirseConCodigo() {
  const input = document.getElementById('eq-codigo');
  const codigo = String(input ? input.value : '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (codigo.length !== 8) {
    mostrarError('El código tiene 8 letras y números (por ejemplo ABCD-2345).');
    marcarCampoInvalido('eq-codigo');
    return;
  }
  if (!confirm('Te vas a sumar a otra clínica: vas a ver sus pacientes y su agenda, y lo que cargues va a quedar en esa clínica. ¿Continuar?')) return;
  await ejecutarAccionEquipo('btn-eq-unirme', async () => {
    const { data, error } = await supabaseClient.rpc('unirse_con_codigo', { p_codigo: codigo });
    if (error) return mostrarError(mensajeErrorEquipo(error, 'No se pudo usar el código. Revisá tu conexión.'));
    mostrarMensaje('¡Listo! Ya formás parte de ' + (data || 'la clínica') + '. Cargando sus datos…', 'success');
    window.setTimeout(() => window.location.reload(), 1200);
  });
}
