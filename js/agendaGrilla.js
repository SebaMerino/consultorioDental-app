// ==========================================
// AGENDA EN GRILLA (vista Día / Semana) Y PANEL "PARA HACER"
// ------------------------------------------
// Sólo cambia cómo se ven y se ubican los turnos: usa los mismos datos
// (turnos, pacientes, config) y las mismas funciones de guardado que la
// lista. Los turnos no tienen duración guardada, así que cada uno se
// dibuja con su duración (AG_DURACION minutos si no tiene una guardada).
// ==========================================

const AG_PASO = 15;            // minutos por fila de la grilla
const AG_DURACION = 30;        // minutos que ocupa cada turno
const AG_FILA_PX = 22;         // alto de una fila de 15 minutos
const AG_RECALL_DIAS = 180;    // pacientes sin venir hace más de ~6 meses

let agendaVista = null;        // 'lista' | 'dia' | 'semana'
let agendaRef = null;          // fecha de referencia de la grilla
let agArrastre = null;         // estado del arrastre en curso
let agAhoraTimer = null;

// ------------------------------------------
// Utilidades de horario
// ------------------------------------------

function agMin(hora) {
  const [h, m] = String(hora || '0:0').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function agHora(min) {
  return String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');
}

function agInicioDia(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function agHoyStr() {
  return fechaStr(new Date());
}

function agClaveVista() {
  const user = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
  return 'consultorio-agenda-vista-' + (user ? user.id : 'local');
}

function agVistaPorDefecto() {
  return window.matchMedia('(min-width: 900px)').matches ? 'semana' : 'lista';
}

function agVistaActual() {
  if (!agendaVista) {
    let guardada = null;
    try { guardada = localStorage.getItem(agClaveVista()); } catch (e) { guardada = null; }
    agendaVista = ['lista', 'dia', 'semana'].includes(guardada) ? guardada : agVistaPorDefecto();
  }
  // La semana no entra en pantallas angostas: se muestra el día.
  if (agendaVista === 'semana' && !window.matchMedia('(min-width: 700px)').matches) return 'dia';
  return agendaVista;
}

function cambiarVistaAgenda(vista) {
  agendaVista = vista;
  try { localStorage.setItem(agClaveVista(), vista); } catch (e) { /* sin almacenamiento local */ }
  renderAgendaGrilla();
}

function navegarAgenda(delta) {
  const base = agendaRef ? new Date(agendaRef) : agInicioDia(new Date());
  if (delta === 0) {
    agendaRef = agInicioDia(new Date());
  } else {
    base.setDate(base.getDate() + delta * (agVistaActual() === 'semana' ? 7 : 1));
    agendaRef = base;
  }
  renderAgendaGrilla();
}

function agDiasVisibles() {
  const ref = agendaRef ? new Date(agendaRef) : agInicioDia(new Date());
  if (agVistaActual() === 'dia') return [ref];
  const lunes = new Date(ref);
  lunes.setDate(ref.getDate() - ((ref.getDay() + 6) % 7));
  const dias = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(lunes);
    d.setDate(lunes.getDate() + i);
    dias.push(d);
  }
  // Se muestran los días laborables y cualquier otro que tenga turnos.
  const conTurnos = new Set(turnos.map(t => t.fecha));
  const diasAtencion = agDiasAtencion();
  const visibles = dias.filter(d => diasAtencion.includes(d.getDay()) || conTurnos.has(fechaStr(d)));
  return visibles.length ? visibles : dias.slice(0, 5);
}

// ------------------------------------------
// Agenda por odontóloga (agendaEquipo.js). Con una sola odontóloga o
// sin la migración, estas funciones devuelven lo de siempre.
// ------------------------------------------

function agPorProfesional() {
  return typeof hayVariasProfesionales === 'function' && hayVariasProfesionales();
}

// Profesionales que se muestran según el filtro de la agenda.
function agProfesionalesVisibles() {
  if (!agPorProfesional()) return [];
  const filtro = filtroProfesionalAgenda();
  if (filtro === 'sin') return [];
  const activas = profesionalesActivos();
  return filtro === 'todas' ? activas : activas.filter(p => p.user_id === filtro);
}

function agDiasAtencion() {
  const profs = agProfesionalesVisibles();
  if (!profs.length) return config.dias;
  return [...new Set(profs.flatMap(p => p.dias))];
}

// Horario a mostrar: el más amplio de las odontólogas visibles.
function agRangoAtencion() {
  const profs = agProfesionalesVisibles();
  if (!profs.length) return { desde: agMin(config.desde || '09:00'), hasta: agMin(config.hasta || '18:00') };
  return {
    desde: Math.min(...profs.map(p => agMin(p.desde))),
    hasta: Math.max(...profs.map(p => agMin(p.hasta)))
  };
}

function agLaborable(ds, profesionalId) {
  if (profesionalId && typeof esLaborablePara === 'function') return esLaborablePara(ds, profesionalId);
  const profs = agProfesionalesVisibles();
  if (!profs.length) return esHabilidado(ds);
  return profs.some(p => esLaborablePara(ds, p.user_id));
}

// Turnos que pasan los filtros de la agenda (búsqueda y estado).
function agTurnosFiltrados() {
  const estado = document.getElementById('agenda-estado')?.value || 'todos';
  const busqueda = (document.getElementById('agenda-buscar')?.value || '').trim().toLocaleLowerCase('es');
  return turnos.filter(t => {
    const paciente = pacientes.find(p => p.id === t.pacId);
    const coincideEstado = estado === 'todos' ||
      (estado === 'activo' && t.estado === 'activo') ||
      (estado === 'confirmado' && t.estado === 'activo' && t.confirmado) ||
      (estado === 'pendiente' && t.estado === 'activo' && !t.confirmado) ||
      t.estado === estado;
    const texto = [paciente?.nombre, paciente?.tel, t.motivo, t.fecha].join(' ').toLocaleLowerCase('es');
    const coincideProfesional = typeof pasaFiltroProfesional !== 'function' || pasaFiltroProfesional(t);
    return coincideEstado && coincideProfesional && (!busqueda || texto.includes(busqueda));
  });
}

function agEstadoClase(t) {
  if (t.estado === 'cancelado') return 'is-cancelado';
  if (t.estado === 'ausente') return 'is-ausente';
  if (t.confirmado) return 'is-confirmado';
  if (diffD(t.fecha) === 2) return 'is-pendiente';
  return 'is-activo';
}

function agEstadoTexto(t) {
  if (t.estado === 'cancelado') return 'Cancelado';
  if (t.estado === 'ausente') return 'No asistió';
  if (t.confirmado) return 'Confirmado';
  return 'Sin confirmar';
}

// Reparte en carriles los turnos que se superponen (por ejemplo, uno
// cancelado y otro activo en el mismo horario).
function agCarriles(lista) {
  const orden = lista.slice().sort((a, b) => agMin(a.hora) - agMin(b.hora));
  const grupos = [];
  let grupo = [];
  let finGrupo = -1;
  orden.forEach(t => {
    const ini = agMin(t.hora);
    if (grupo.length && ini >= finGrupo) {
      grupos.push(grupo);
      grupo = [];
    }
    grupo.push(t);
    finGrupo = Math.max(finGrupo, ini + duracionTurno(t));
  });
  if (grupo.length) grupos.push(grupo);

  const res = new Map();
  grupos.forEach(g => {
    const finCarril = [];
    g.forEach(t => {
      const ini = agMin(t.hora);
      let c = finCarril.findIndex(fin => fin <= ini);
      if (c === -1) {
        c = finCarril.length;
        finCarril.push(0);
      }
      finCarril[c] = ini + duracionTurno(t);
      res.set(t.id, { carril: c, total: 0, grupo: g });
    });
    const total = finCarril.length;
    g.forEach(t => { res.get(t.id).total = total; });
  });
  return res;
}

// ------------------------------------------
// Render
// ------------------------------------------

// "21 – 26 de diciembre de 2026" o "28 de diciembre – 1 de enero de 2027"
function agRangoSemana(ini, fin) {
  const mes = d => d.toLocaleDateString('es-AR', { month: 'long' });
  if (ini.getFullYear() !== fin.getFullYear()) {
    return ini.getDate() + ' de ' + mes(ini) + ' de ' + ini.getFullYear() + ' – ' + fin.getDate() + ' de ' + mes(fin) + ' de ' + fin.getFullYear();
  }
  if (ini.getMonth() !== fin.getMonth()) {
    return ini.getDate() + ' de ' + mes(ini) + ' – ' + fin.getDate() + ' de ' + mes(fin) + ' de ' + fin.getFullYear();
  }
  return ini.getDate() + ' – ' + fin.getDate() + ' de ' + mes(fin) + ' de ' + fin.getFullYear();
}

function renderAgendaGrilla() {
  const vista = agVistaActual();
  const wrap = document.getElementById('agenda-grilla');
  const lista = document.getElementById('agenda-lista');
  document.querySelectorAll('#agenda-vistas [data-vista]').forEach(b => {
    const activa = b.dataset.vista === (agendaVista === 'semana' && vista === 'dia' ? 'semana' : vista);
    b.classList.toggle('is-active', activa);
    b.setAttribute('aria-pressed', activa ? 'true' : 'false');
  });
  if (!wrap || !lista) return;

  if (vista === 'lista') {
    wrap.hidden = true;
    lista.hidden = false;
    detenerLineaAhora();
    return;
  }
  wrap.hidden = false;
  lista.hidden = true;

  const dias = agDiasVisibles();
  const filtrados = agTurnosFiltrados();
  const fechasVisibles = new Set(dias.map(fechaStr));
  const enVista = filtrados.filter(t => fechasVisibles.has(t.fecha));

  // Rango horario: el del consultorio, ampliado si hay turnos fuera de él.
  const rango = agRangoAtencion();
  let desde = Math.floor(rango.desde / 60) * 60;
  let hasta = Math.ceil(rango.hasta / 60) * 60;
  enVista.forEach(t => {
    desde = Math.min(desde, Math.floor(agMin(t.hora) / 60) * 60);
    hasta = Math.max(hasta, Math.ceil((agMin(t.hora) + duracionTurno(t)) / 60) * 60);
  });
  if (hasta <= desde) hasta = desde + 60;
  const filas = (hasta - desde) / AG_PASO;
  const alto = filas * AG_FILA_PX;

  const hoyS = agHoyStr();
  const titulo = vista === 'dia' ?
    dias[0].toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) :
    agRangoSemana(dias[0], dias[dias.length - 1]);

  const horas = [];
  for (let m = desde; m < hasta; m += 60) {
    horas.push('<div class="ag-hora" style="top:' + ((m - desde) / AG_PASO) * AG_FILA_PX + 'px">' + agHora(m) + '</div>');
  }

  const porProfesional = vista === 'dia' && agPorProfesional() && filtroProfesionalAgenda() === 'todas';
  const colorBloque = t => (agPorProfesional() && t.profesionalId ? ' has-prof" style="--prof:' + colorProfesional(t.profesionalId) + ';' : '" style="');
  const nombreBloque = t => (agPorProfesional() && t.profesionalId ? ', con ' + nombreProfesional(t.profesionalId) : '');

  // Cada columna: un día (semana) o, en la vista Día con varias
  // odontólogas, una odontóloga (más "Sin asignar" si hace falta).
  const columnasDef = [];
  dias.forEach(d => {
    const ds = fechaStr(d);
    const delDia = enVista.filter(t => t.fecha === ds);
    if (!porProfesional) {
      columnasDef.push({ d, ds, delDia, prof: null });
      return;
    }
    profesionalesActivos().forEach(p => {
      columnasDef.push({ d, ds, delDia: delDia.filter(t => t.profesionalId === p.user_id), prof: p });
    });
    const otros = delDia.filter(t => !t.profesionalId || !profesionalesActivos().some(p => p.user_id === t.profesionalId));
    if (otros.length) columnasDef.push({ d, ds, delDia: otros, prof: 'sin' });
  });

  const columnas = columnasDef.map(({ d, ds, delDia, prof }) => {
    const profId = prof && prof !== 'sin' ? prof.user_id : null;
    const laborable = prof === 'sin' ? esHabilidado(ds) : agLaborable(ds, profId || (filtroProfesionalAgenda() !== 'todas' && filtroProfesionalAgenda() !== 'sin' ? filtroProfesionalAgenda() : null));
    const pasado = ds < hoyS;
    const carriles = agCarriles(delDia);
    const bloques = delDia.map(t => {
      const pac = pacientes.find(p => p.id === t.pacId);
      const nombre = pac ? pac.nombre : 'Paciente';
      const top = ((agMin(t.hora) - desde) / AG_PASO) * AG_FILA_PX;
      const dur = duracionTurno(t);
      const h = (dur / AG_PASO) * AG_FILA_PX - 2;
      const c = carriles.get(t.id);
      const ancho = 100 / c.total;
      const movible = t.estado === 'activo' && t.fecha >= hoyS;
      return '<button type="button" class="ag-turno ' + agEstadoClase(t) + (movible ? ' is-movible' : '') + (dur < 30 ? ' is-corto' : '') + colorBloque(t) +
        'top:' + top + 'px;height:' + h + 'px;left:calc(' + (c.carril * ancho) + '% + 2px);width:calc(' + ancho + '% - 4px)" data-id="' + t.id + '"' +
        ' aria-label="' + escapeHtml(t.hora + ' a ' + agHora(agMin(t.hora) + dur) + ' ' + nombre + nombreBloque(t) + ', ' + (t.motivo || 'sin motivo') + ', ' + agEstadoTexto(t)) + '">' +
        '<span class="ag-turno-hora num">' + escapeHtml(t.hora) + '</span>' +
        '<span class="ag-turno-nombre">' + escapeHtml(nombre) + '</span>' +
        '<span class="ag-turno-motivo">' + escapeHtml(t.motivo || '') + '</span>' +
        '</button>';
    }).join('');
    let cab = '';
    if (porProfesional) {
      cab = prof === 'sin' ?
        '<div class="ag-col-head ag-col-head--prof"><span class="ag-prof-nombre">Sin asignar</span></div>' :
        '<div class="ag-col-head ag-col-head--prof" style="--prof:' + colorProfesional(prof.user_id) + '"><i class="ag-prof-dot" aria-hidden="true"></i><span class="ag-prof-nombre">' + escapeHtml(prof.nombre) + '</span></div>';
    } else if (vista !== 'dia') {
      cab = '<div class="ag-col-head' + (ds === hoyS ? ' is-hoy' : '') + '"><span>' +
        d.toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', '') + '</span><strong class="num">' + d.getDate() + '</strong></div>';
    }
    return '<div class="ag-col' + (laborable ? '' : ' is-libre') + (pasado ? ' is-pasado' : '') + (ds === hoyS ? ' is-hoy' : '') + '" data-fecha="' + ds + '"' +
      (prof ? ' data-prof="' + escapeHtml(profId || 'sin') + '"' : '') + '>' +
      cab +
      '<div class="ag-col-body" style="height:' + alto + 'px" data-desde="' + desde + '">' + bloques + '</div>' +
      '</div>';
  }).join('');

  wrap.innerHTML =
    '<div class="ag-toolbar">' +
      '<div class="ag-nav">' +
        '<button type="button" class="icon-btn" onclick="navegarAgenda(-1)" aria-label="Anterior">' + icon('chevronLeft') + '</button>' +
        '<button type="button" class="btn btn-ghost ag-hoy-btn" onclick="navegarAgenda(0)">Hoy</button>' +
        '<button type="button" class="icon-btn" onclick="navegarAgenda(1)" aria-label="Siguiente">' + icon('chevronRight') + '</button>' +
      '</div>' +
      '<span class="ag-titulo" aria-live="polite">' + escapeHtml(titulo) + '</span>' +
      '<span class="ag-ayuda">Tocá un horario libre para dar un turno' + (window.matchMedia('(pointer: fine)').matches ? ' · arrastrá un turno para moverlo' : '') + '</span>' +
    '</div>' +
    '<div class="ag-leyenda" aria-hidden="true">' +
      '<span class="ag-ley is-activo">Sin confirmar</span><span class="ag-ley is-pendiente">Confirmar (2 días)</span>' +
      '<span class="ag-ley is-confirmado">Confirmado</span><span class="ag-ley is-cancelado">Cancelado / ausente</span>' +
      (agPorProfesional() && !porProfesional ? agProfesionalesVisibles().map(p => '<span class="ag-ley ag-ley--prof" style="--prof:' + colorProfesional(p.user_id) + '">' + escapeHtml(p.nombre) + '</span>').join('') : '') +
    '</div>' +
    '<div class="ag-scroll">' +
      '<div class="ag-grid ag-grid--' + vista + (porProfesional ? ' ag-grid--prof' : '') + '" style="--ag-fila:' + AG_FILA_PX + 'px">' +
        '<div class="ag-horas">' + (vista === 'dia' && !porProfesional ? '' : '<div class="ag-col-head ag-col-head--vacio"></div>') +
          '<div class="ag-horas-body" style="height:' + alto + 'px">' + horas.join('') + '</div></div>' +
        '<div class="ag-cols">' + columnas + '</div>' +
      '</div>' +
    '</div>';

  wrap.querySelectorAll('.ag-col-body').forEach(body => {
    body.addEventListener('click', onClickHuecoAgenda);
  });
  wrap.querySelectorAll('.ag-turno').forEach(b => {
    b.addEventListener('pointerdown', onPointerDownTurno);
    b.addEventListener('click', onClickTurnoAgenda);
  });
  actualizarLineaAhora();
  iniciarLineaAhora();
  agScrollInicial(wrap, desde);
}

// Al abrir la grilla se baja hasta la hora actual (o al primer turno).
function agScrollInicial(wrap, desde) {
  const scroll = wrap.querySelector('.ag-scroll');
  if (!scroll || scroll.dataset.posicionado) return;
  scroll.dataset.posicionado = '1';
  const ahora = new Date();
  const min = ahora.getHours() * 60 + ahora.getMinutes();
  const objetivo = Math.max(0, ((min - desde) / AG_PASO) * AG_FILA_PX - 80);
  scroll.scrollTop = objetivo;
}

function actualizarLineaAhora() {
  document.querySelectorAll('.ag-ahora').forEach(el => el.remove());
  const col = document.querySelector('.ag-col.is-hoy .ag-col-body');
  if (!col) return;
  const desde = Number(col.dataset.desde);
  const ahora = new Date();
  const min = ahora.getHours() * 60 + ahora.getMinutes();
  const top = ((min - desde) / AG_PASO) * AG_FILA_PX;
  if (top < 0 || top > col.offsetHeight) return;
  const linea = document.createElement('div');
  linea.className = 'ag-ahora';
  linea.style.top = top + 'px';
  linea.setAttribute('aria-hidden', 'true');
  col.appendChild(linea);
}

function iniciarLineaAhora() {
  if (agAhoraTimer) return;
  agAhoraTimer = setInterval(actualizarLineaAhora, 60000);
}

function detenerLineaAhora() {
  if (agAhoraTimer) clearInterval(agAhoraTimer);
  agAhoraTimer = null;
}

// ------------------------------------------
// Interacción: crear en un hueco, ver un turno, arrastrar
// ------------------------------------------

function agMinutoEnColumna(body, clientY) {
  const rect = body.getBoundingClientRect();
  const desde = Number(body.dataset.desde);
  const y = Math.max(0, Math.min(clientY - rect.top, rect.height - 1));
  return desde + Math.floor(y / AG_FILA_PX) * AG_PASO;
}

function onClickHuecoAgenda(e) {
  if (e.target.closest('.ag-turno')) return;
  const body = e.currentTarget;
  const fecha = body.parentElement.dataset.fecha;
  // Los turnos se dan cada 30 minutos: el clic se ajusta a la media hora.
  const min = Math.floor(agMinutoEnColumna(body, e.clientY) / 30) * 30;
  const prof = body.parentElement.dataset.prof;
  nuevoTurnoEn(fecha, agHora(min), prof && prof !== 'sin' ? prof : null);
}

function nuevoTurnoEn(fecha, hora, profesionalId) {
  const ahora = new Date();
  const hoyS = agHoyStr();
  if (fecha < hoyS || (fecha === hoyS && agMin(hora) < ahora.getHours() * 60 + ahora.getMinutes())) {
    mostrarError('Ese horario ya pasó. Elegí uno a partir de ahora.');
    return;
  }
  if (typeof turnoEditId !== 'undefined') turnoEditId = null;
  abrirModal('turno');
  document.getElementById('f-fecha').value = fecha;
  document.getElementById('f-hora').value = hora;
  if (profesionalId && typeof prepararProfesionalTurno === 'function') prepararProfesionalTurno(profesionalId);
}

function onClickTurnoAgenda(e) {
  if (agArrastre && agArrastre.movido) return;
  const id = Number(e.currentTarget.dataset.id);
  abrirTurnoAgenda(id, e.currentTarget);
}

function abrirTurnoAgenda(id) {
  const t = turnos.find(x => x.id === id);
  if (!t) return;
  const pop = document.getElementById('ag-pop');
  const cuerpo = document.getElementById('ag-pop-body');
  if (!pop || !cuerpo) return;
  cuerpo.innerHTML = cardTurno(t, t.fecha === agHoyStr());
  // Cualquier acción del turno (confirmar, cancelar, reprogramar, WhatsApp)
  // cierra el panel: la grilla se vuelve a dibujar con el dato nuevo.
  cuerpo.onclick = e => {
    if (e.target.closest('button, a')) setTimeout(cerrarTurnoAgenda, 0);
  };
  pop.hidden = false;
  pop.focus();
}

function cerrarTurnoAgenda() {
  const pop = document.getElementById('ag-pop');
  if (pop) pop.hidden = true;
}

// El arrastre sólo se activa con mouse o lápiz: en pantallas táctiles el
// dedo desplaza la grilla y el turno se mueve con "Reprogramar".
function onPointerDownTurno(e) {
  const el = e.currentTarget;
  if (e.pointerType === 'touch' || e.button !== 0 || !el.classList.contains('is-movible')) {
    agArrastre = null;
    return;
  }
  const rect = el.getBoundingClientRect();
  agArrastre = {
    el,
    id: Number(el.dataset.id),
    x0: e.clientX,
    y0: e.clientY,
    offsetY: e.clientY - rect.top,
    movido: false,
    destino: null
  };
  el.setPointerCapture(e.pointerId);
  el.addEventListener('pointermove', onPointerMoveTurno);
  el.addEventListener('pointerup', onPointerUpTurno, { once: true });
  el.addEventListener('pointercancel', onPointerCancelTurno, { once: true });
}

function onPointerMoveTurno(e) {
  const a = agArrastre;
  if (!a) return;
  if (!a.movido && Math.hypot(e.clientX - a.x0, e.clientY - a.y0) < 6) return;
  if (!a.movido) {
    a.movido = true;
    a.fantasma = a.el.cloneNode(true);
    a.fantasma.classList.add('is-fantasma');
    a.el.classList.add('is-arrastrando');
  }
  // Busca la columna bajo el puntero (el turno capturado no tapa la búsqueda).
  a.el.style.pointerEvents = 'none';
  const debajo = document.elementFromPoint(e.clientX, e.clientY);
  a.el.style.pointerEvents = '';
  const body = debajo && debajo.closest('.ag-col-body');
  if (!body) return;
  const min = agMinutoEnColumna(body, e.clientY - a.offsetY + AG_FILA_PX / 2);
  const fecha = body.parentElement.dataset.fecha;
  a.destino = { fecha, hora: agHora(min), prof: body.parentElement.dataset.prof };
  const desde = Number(body.dataset.desde);
  a.fantasma.style.top = ((min - desde) / AG_PASO) * AG_FILA_PX + 'px';
  a.fantasma.style.left = '2px';
  a.fantasma.style.width = 'calc(100% - 4px)';
  a.fantasma.querySelector('.ag-turno-hora').textContent = a.destino.hora;
  if (a.fantasma.parentElement !== body) body.appendChild(a.fantasma);
}

function agLimpiarArrastre() {
  const a = agArrastre;
  if (!a) return;
  a.el.removeEventListener('pointermove', onPointerMoveTurno);
  a.el.classList.remove('is-arrastrando');
  if (a.fantasma) a.fantasma.remove();
}

function onPointerCancelTurno() {
  agLimpiarArrastre();
  agArrastre = null;
}

async function onPointerUpTurno() {
  const a = agArrastre;
  agLimpiarArrastre();
  if (!a || !a.movido || !a.destino) {
    // Fue un clic: lo maneja onClickTurnoAgenda.
    setTimeout(() => { agArrastre = null; }, 0);
    return;
  }
  // El clic que sigue al soltar no debe abrir el turno.
  setTimeout(() => { agArrastre = null; }, 0);
  await moverTurnoAgenda(a.id, a.destino.fecha, a.destino.hora, a.destino.prof);
}

async function moverTurnoAgenda(id, fecha, hora, destinoProf) {
  const t = turnos.find(x => x.id === id);
  // Columna de otra odontóloga (vista Día): el turno pasa a ser con ella.
  const profNuevo = destinoProf && destinoProf !== 'sin' ? destinoProf : t && t.profesionalId;
  const cambiaProf = !!t && (profNuevo || null) !== (t.profesionalId || null);
  if (!t || (t.fecha === fecha && t.hora === hora && !cambiaProf)) return false;
  const ahora = new Date();
  const hoyS = agHoyStr();
  if (fecha < hoyS || (fecha === hoyS && agMin(hora) < ahora.getHours() * 60 + ahora.getMinutes())) {
    mostrarError('No se puede mover un turno a un horario que ya pasó.');
    return false;
  }
  if (typeof refrescarTurnosDelDia === 'function') await refrescarTurnosDelDia(fecha);
  const candidatos = typeof turnosQueChocanCon === 'function' ? turnosQueChocanCon(turnos, profNuevo) : turnos;
  const ocupado = buscarTurnoEnHorario(candidatos, fecha, hora, id);
  if (ocupado) {
    const pac = pacientes.find(p => p.id === ocupado.pacId);
    mostrarError('Ese horario ya está ocupado' + (pac ? ' por ' + pac.nombre : '') + '.');
    return false;
  }
  const superpuesto = buscarTurnoSuperpuesto(candidatos, fecha, hora, duracionTurno(t), id);
  if (superpuesto && !confirm('En ese horario se superpone con el turno de ' + textoSuperposicion(superpuesto) + '. ¿Moverlo igual?')) return false;
  if (!agLaborable(fecha, profNuevo) && !confirm((profNuevo && agPorProfesional() ? nombreProfesional(profNuevo) + ' no atiende ese día o lo tiene bloqueado' : 'Ese día no es laborable o está bloqueado') + '. ¿Mover el turno igual?')) return false;

  const pac = pacientes.find(p => p.id === t.pacId);
  const fechaLinda = parseDate(fecha).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
  if (!confirm('¿Mover el turno de ' + (pac ? pac.nombre : 'este paciente') + ' al ' + fechaLinda + ' a las ' + hora + ' hs' +
    (cambiaProf ? ', con ' + nombreProfesional(profNuevo) : '') + '?' +
    (t.confirmado ? '\n\nEl turno estaba confirmado: queda como "sin confirmar" para que le avises el cambio.' : ''))) return false;

  const antes = { fecha: t.fecha, hora: t.hora, confirmado: t.confirmado, profesionalId: t.profesionalId };
  t.fecha = fecha;
  t.hora = hora;
  if (cambiaProf) t.profesionalId = profNuevo;
  t.confirmado = false;
  if (!await save()) {
    Object.assign(t, antes);
    renderAll();
    return false;
  }
  mostrarMensaje('Turno movido al ' + fechaLinda + ' a las ' + hora + ' hs. Avisale al paciente.', 'success', 4000);
  renderAll();
  return true;
}

// ------------------------------------------
// Panel "Para hacer" (huecos, sin confirmar mañana, recall)
// ------------------------------------------

function huecosLibresDe(p, dias, maximo) {
  const ahora = new Date();
  const minAhora = ahora.getHours() * 60 + ahora.getMinutes();
  const hoyS = agHoyStr();
  const desde = agMin(p.desde);
  const hasta = agMin(p.hasta);
  const res = [];
  for (let i = 0; i < dias && res.length < maximo; i++) {
    const d = agInicioDia(new Date());
    d.setDate(d.getDate() + i);
    const ds = fechaStr(d);
    if (!esLaborablePara(ds, p.user_id)) continue;
    for (let m = Math.ceil(desde / 30) * 30; m + AG_DURACION <= hasta; m += 30) {
      if (ds === hoyS && m <= minAhora) continue;
      const ocupado = turnos.some(t => t.fecha === ds && t.estado === 'activo' &&
        (!t.profesionalId || t.profesionalId === p.user_id) &&
        agMin(t.hora) < m + AG_DURACION && agMin(t.hora) + duracionTurno(t) > m);
      if (!ocupado) res.push({ fecha: ds, hora: agHora(m), prof: p.user_id });
      if (res.length >= maximo) break;
    }
  }
  return res;
}

function huecosLibres(dias = 7, maximo = 200) {
  const profs = agProfesionalesVisibles();
  if (profs.length) {
    // Con varias odontólogas: los huecos de cada una, en orden de fecha y hora.
    return profs.flatMap(p => huecosLibresDe(p, dias, maximo))
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.hora.localeCompare(b.hora))
      .slice(0, maximo);
  }
  const ahora = new Date();
  const minAhora = ahora.getHours() * 60 + ahora.getMinutes();
  const hoyS = agHoyStr();
  const desde = agMin(config.desde || '09:00');
  const hasta = agMin(config.hasta || '18:00');
  const res = [];
  for (let i = 0; i < dias && res.length < maximo; i++) {
    const d = agInicioDia(new Date());
    d.setDate(d.getDate() + i);
    const ds = fechaStr(d);
    if (!esHabilidado(ds)) continue;
    for (let m = Math.ceil(desde / 30) * 30; m + AG_DURACION <= hasta; m += 30) {
      if (ds === hoyS && m <= minAhora) continue;
      const ocupado = turnos.some(t => t.fecha === ds && t.estado === 'activo' &&
        agMin(t.hora) < m + AG_DURACION && agMin(t.hora) + duracionTurno(t) > m);
      if (!ocupado) res.push({ fecha: ds, hora: agHora(m) });
      if (res.length >= maximo) break;
    }
  }
  return res;
}

function ultimaVisita(p) {
  const hoyS = agHoyStr();
  let ultima = '';
  turnos.forEach(t => {
    if (t.pacId === p.id && t.estado === 'activo' && t.fecha < hoyS && t.fecha > ultima) ultima = t.fecha;
  });
  (p.tratamientos || []).forEach(t => {
    const f = String(t.fecha || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(f) && f <= hoyS && f > ultima && !t.anulado) ultima = f;
  });
  // Perfil secretaria: no ve los tratamientos, sólo la fecha de la última atención.
  const atencion = String(p.ultimaAtencion || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(atencion) && atencion <= hoyS && atencion > ultima) ultima = atencion;
  return ultima;
}

function pacientesParaRecall() {
  const hoyS = agHoyStr();
  const limite = agInicioDia(new Date());
  limite.setDate(limite.getDate() - AG_RECALL_DIAS);
  const limiteS = fechaStr(limite);
  return pacientes
    .map(p => ({ p, ultima: ultimaVisita(p) }))
    .filter(({ p, ultima }) => ultima && ultima < limiteS &&
      !turnos.some(t => t.pacId === p.id && t.estado === 'activo' && t.fecha >= hoyS))
    .sort((a, b) => a.ultima.localeCompare(b.ultima));
}

function linkRecall(p) {
  const texto = '¡Hola, ' + primerNombreAg(p.nombre) + '! Hace un tiempo que no te vemos en el consultorio de ' +
    nombreProfesionalActual() + '. ¿Querés que te agendemos un control? Respondé este mensaje y coordinamos el día.';
  return 'https://wa.me/' + telWhatsApp(p.tel) + '?text=' + encodeURIComponent(texto);
}

function primerNombreAg(nombre) {
  return String(nombre || '').trim().split(/\s+/)[0] || '';
}

function haceCuanto(fecha) {
  const dias = Math.round((agInicioDia(new Date()) - parseDate(fecha)) / 86400000);
  const anios = Math.floor(dias / 365.25);
  if (anios >= 1) return 'hace ' + (anios === 1 ? 'más de 1 año' : 'más de ' + anios + ' años');
  return 'hace ' + Math.floor(dias / 30.44) + ' meses';
}

function renderParaHacer() {
  const cont = document.getElementById('agenda-acciones');
  if (!cont) return;

  const huecos = huecosLibres(7);
  const manana = turnos.filter(t => diffD(t.fecha) === 1 && t.estado === 'activo' && !t.confirmado)
    .sort((a, b) => a.hora.localeCompare(b.hora));
  const recall = pacientesParaRecall();

  const chipsHuecos = huecos.slice(0, 4).map(h =>
    '<button type="button" class="todo-chip"' + (h.prof ? ' style="--prof:' + colorProfesional(h.prof) + '"' : '') +
    ' onclick="nuevoTurnoEn(\'' + h.fecha + '\', \'' + h.hora + '\'' + (h.prof ? ', \'' + h.prof + '\'' : '') + ')">' +
    escapeHtml(parseDate(h.fecha).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric' }).replace('.', '')) + ' · ' + h.hora +
    (h.prof && agProfesionalesVisibles().length > 1 ? ' · ' + escapeHtml(primerNombreAg(nombreProfesional(h.prof))) : '') +
    '</button>').join('');

  const filasManana = manana.slice(0, 3).map(t => {
    const p = pacientes.find(x => x.id === t.pacId);
    return '<li><span class="num">' + escapeHtml(t.hora) + '</span> ' + escapeHtml(p ? p.nombre : 'Paciente') +
      ' <a class="todo-link" href="' + linkWhatsAppTurno(t, 'confirmar') + '" target="_blank" rel="noopener noreferrer">Pedir confirmación</a></li>';
  }).join('');

  const filasRecall = recall.slice(0, 3).map(({ p, ultima }) =>
    '<li><button type="button" class="todo-name" onclick="abrirDetalle(' + p.id + ')">' + escapeHtml(p.nombre) + '</button> <span class="todo-meta">' + haceCuanto(ultima) + '</span>' +
    (p.tel ? ' <a class="todo-link" href="' + linkRecall(p) + '" target="_blank" rel="noopener noreferrer">Invitar a control</a>' : '') + '</li>').join('');

  cont.innerHTML =
    '<section class="todo-card">' +
      '<header><span class="todo-ico is-teal" aria-hidden="true">' + icon('calendar') + '</span><div><strong class="num">' + huecos.length + '</strong><span>' + (huecos.length === 1 ? 'horario libre' : 'horarios libres') + ' en 7 días</span></div></header>' +
      (huecos.length ? '<div class="todo-chips">' + chipsHuecos + '</div>' : '<p class="todo-empty">La semana está completa.</p>') +
    '</section>' +
    '<section class="todo-card">' +
      '<header><span class="todo-ico is-warn" aria-hidden="true">' + icon('alert') + '</span><div><strong class="num">' + manana.length + '</strong><span>sin confirmar para mañana</span></div></header>' +
      (manana.length ? '<ul class="todo-list">' + filasManana + '</ul>' + (manana.length > 3 ? '<button type="button" class="todo-more" onclick="goTab(\'alertas\')">Ver los ' + manana.length + ' en Alertas</button>' : '') :
        '<p class="todo-empty">Todo confirmado para mañana.</p>') +
    '</section>' +
    '<section class="todo-card">' +
      '<header><span class="todo-ico is-violet" aria-hidden="true">' + icon('repeat') + '</span><div><strong class="num">' + recall.length + '</strong><span>' + (recall.length === 1 ? 'paciente' : 'pacientes') + ' sin control hace +6 meses</span></div></header>' +
      (recall.length ? '<ul class="todo-list">' + filasRecall + '</ul>' + (recall.length > 3 ? '<button type="button" class="todo-more" onclick="verRecallCompleto()">Ver los ' + recall.length + '</button>' : '') :
        '<p class="todo-empty">Nadie pendiente de control.</p>') +
    '</section>';
}

function verRecallCompleto() {
  const recall = pacientesParaRecall();
  const pop = document.getElementById('ag-pop');
  const cuerpo = document.getElementById('ag-pop-body');
  if (!pop || !cuerpo) return;
  cuerpo.onclick = e => {
    if (e.target.closest('button, a')) setTimeout(cerrarTurnoAgenda, 0);
  };
  cuerpo.innerHTML = '<div class="card"><div class="sec" style="margin-top:0">Pacientes sin control hace más de 6 meses</div><ul class="todo-list todo-list--full">' +
    recall.map(({ p, ultima }) =>
      '<li><button type="button" class="todo-name" onclick="abrirDetalle(' + p.id + ')">' + escapeHtml(p.nombre) + '</button> <span class="todo-meta">última visita ' + fmtFecha(ultima) + '</span>' +
      (p.tel ? ' <a class="todo-link" href="' + linkRecall(p) + '" target="_blank" rel="noopener noreferrer">Invitar a control</a>' : '') + '</li>').join('') +
    '</ul></div>';
  pop.hidden = false;
  pop.focus();
}

// Al cambiar el tamaño de la ventana se recalcula la vista (semana ↔ día).
let agResizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(agResizeTimer);
  agResizeTimer = setTimeout(() => {
    if (document.getElementById('agenda-grilla') && typeof turnos !== 'undefined') renderAgendaGrilla();
  }, 200);
});
