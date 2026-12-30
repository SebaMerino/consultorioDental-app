// ==========================================
// GESTIÓN DE AGENDA Y TURNOS
// ==========================================
/*
function renderAgenda() {
    const proxFin = new Date(hoy);
    proxFin.setDate(proxFin.getDate() + 7);
 
    const th = turnos.filter(t => t.fecha === hoyStr && t.estado === 'activo').sort((a, b) => a.hora.localeCompare(b.hora));
    const tp = turnos.filter(t => t.fecha > hoyStr && parseDate(t.fecha) <= proxFin && t.estado === 'activo').sort((a, b) => a.fecha.localeCompare(b.fecha) || a.hora.localeCompare(b.hora));
 
    document.getElementById('s-hoy').textContent = th.length;
    document.getElementById('s-sem').textContent = turnos.filter(t => t.fecha >= hoyStr && parseDate(t.fecha) <= proxFin && t.estado === 'activo').length;
 
    const conA = pacientes.filter(p => (p.ausencias || 0) >= 2);
    document.getElementById('ausencias-alerta').innerHTML = conA.length ?
      '<div class="card" style="background:var(--orange-light);border-color:#F59E0B;margin-bottom:10px"><div style="font-size:13px;font-weight:600;color:#92400E;margin-bottom:4px">⚠️ Pacientes con ausencias reiteradas</div>' + conA.map(p => '<div style="font-size:12px;color:#92400E">' + escapeHtml(p.nombre) + ' — ' + p.ausencias + ' ausencias</div>').join('') + '</div>' :
      '';
 
    document.getElementById('lista-hoy').innerHTML = th.length ? th.map(t => cardTurno(t, true)).join('') : '<div class="empty">Sin turnos hoy 🎉</div>';
    document.getElementById('lista-prox').innerHTML = tp.length ? tp.map(t => cardTurno(t, false)).join('') : '<div class="empty">Sin próximos turnos</div>';
  }
 
function cardTurno(t, esHoy) {
    const pac = pacientes.find(p => p.id === t.pacId);
    const nombre = pac ? escapeHtml(pac.nombre) : 'Paciente';
    const diff = diffD(t.fecha);
    const needsConfirm = diff === 2 && !t.confirmado && t.estado === 'activo';
    const cancelado = t.estado === 'cancelado';
    const ausente = t.estado === 'ausente';
    const finalizado = cancelado || ausente;
 
    const badge = cancelado ? '<span class="badge b-cancel">Cancelado</span>' :
      ausente ? '<span class="badge b-red">No asistió</span>' :
      t.confirmado ? '<span class="badge b-ok">✓ Confirmado</span>' :
      (needsConfirm ? '<span class="badge b-pend">⚠ Confirmar</span>' : (esHoy ? '<span class="badge b-info">Hoy</span>' : ''));
    const fechaLine = esHoy ? '' : ' · <span style="color:var(--text2)">' + parseDate(t.fecha).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' }) + '</span>';
    const fechaLinda = parseDate(t.fecha).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
 
    const msgR = encodeURIComponent('\u00A1Hola, ' + (pac ? pac.nombre : 'Paciente') + '! Te recordamos tu turno con ' + nombreProfesionalActual() + ', el ' + fechaLinda.replace(', ', ' ') + ' a las ' + t.hora + ' hs. \u00A1Te esperamos!');
 
    const msgC = encodeURIComponent('\u00A1Hola, ' + (pac ? pac.nombre : 'Paciente') + '! Te recordamos tu turno con ' + nombreProfesionalActual() + ', el ' + fechaLinda.replace(', ', ' ') + ' a las ' + t.hora + ' hs. Por favor, responde SI para confirmar tu turno o NO para cancelarlo. \u00A1Gracias!');
    const recTag = t.recurrente ? '<span class="badge b-purple" style="font-size:10px">🔁 ' + t.recurrente + '</span> ' : '';
 
    return '<div class="card' + (finalizado ? ' card-cancelado' : '') + '"><div class="card-row" style="margin-bottom:6px"><span style="font-size:14px;font-weight:600">' + t.hora + 'hs' + fechaLine + '</span><div style="display:flex;gap:4px;align-items:center">' + recTag + badge + '</div></div><div style="font-size:15px;font-weight:500">' + nombre + '</div><div style="font-size:13px;color:var(--text2);margin-bottom:2px">' + (t.motivo || 'Sin motivo') + '</div>' +
      (!finalizado ?
        '<div class="turno-actions"><a class="btn-wa" href="https://wa.me/' + telWhatsApp(t.tel) + '?text=' + msgR + '" target="_blank">' + waIcon + ' Recordatorio</a>' + (needsConfirm ? '<a class="btn-wa btn-wa-orange" href="https://wa.me/' + telWhatsApp(t.tel) + '?text=' + msgC + '" target="_blank">' + waIcon + ' Confirmar</a>' : '') + (!t.confirmado ? '<button class="btn" style="font-size:12px;padding:6px 10px;background:var(--green-light);color:var(--green-dark);border-color:var(--green)" onclick="marcarConfirmado(' + t.id + ')">✓ Confirmó</button>' : '') + ' <button class="btn" style="font-size:12px;padding:6px 10px" onclick="marcarCancelado(' + t.id + ')">✕ Canceló</button>' + ' <button class="btn btn-red" style="font-size:12px;padding:6px 10px" onclick="marcarAusente(' + t.id + ')">🚫 No asistió</button>' + (pac ? '<button class="btn" style="font-size:12px;padding:6px 10px" onclick="abrirDetalle(' + pac.id + ')">📋</button>' : '') + '</div>' :
        '<div class="turno-actions"><button class="btn btn-del" style="font-size:12px;padding:6px 10px" onclick="eliminarTurno(' + t.id + ')">Eliminar</button></div>'
      ) + '</div>';
  }
 
  async function marcarConfirmado(id) {
    const t = turnos.find(x => x.id === id);
    if (t) {
      t.confirmado = true;
      await save();
      renderAll();
    }
  }
 
  async function marcarCancelado(id) {
    if (!confirm('¿Marcar como cancelado? No se registrará como ausencia.')) return;
    const t = turnos.find(x => x.id === id);
    if (t) {
      t.estado = 'cancelado';
      await save();
      renderAll();
    }
  }
 
  async function marcarAusente(id) {
    if (!confirm('¿El paciente no se presentó sin avisar? Se sumará una ausencia a su historial.')) return;
    const t = turnos.find(x => x.id === id);
    if (t) {
      t.estado = 'ausente';
      const pac = pacientes.find(p => p.id === t.pacId);
      if (pac) pac.ausencias = (pac.ausencias || 0) + 1;
      await save();
      renderAll();
    }
  }
 
  function eliminarTurno(id) {
    if (!confirm('¿Eliminar turno?')) return;
    turnos = turnos.filter(t => t.id !== id);
    save();
    renderAll();
  }

*/

// ==========================================
// GESTIÓN DE AGENDA Y TURNOS
// ==========================================
 
function renderAgenda() {
    const proxFin = new Date(hoy);
    proxFin.setDate(proxFin.getDate() + 7);
    // Filtro por odontóloga (agendaEquipo.js); sin varias, pasa todo.
    if (typeof renderFiltroProfesional === 'function') renderFiltroProfesional();
    const deLaProfesional = t => typeof pasaFiltroProfesional !== 'function' || pasaFiltroProfesional(t);

    const desdeSemana = fechaStr(proxFin);
    const estado = document.getElementById('agenda-estado')?.value || 'todos';
    const busqueda = (document.getElementById('agenda-buscar')?.value || '').trim().toLocaleLowerCase('es');
    const turnoEnRango = turnos.filter(t => t.fecha >= hoyStr && t.fecha <= desdeSemana);
    const filtrados = turnoEnRango.filter(t => {
      const paciente = pacientes.find(p => p.id === t.pacId);
      const coincideEstado = estado === 'todos' ||
        (estado === 'activo' && t.estado === 'activo') ||
        (estado === 'confirmado' && t.estado === 'activo' && t.confirmado) ||
        (estado === 'pendiente' && t.estado === 'activo' && !t.confirmado) ||
        t.estado === estado;
      const texto = [paciente?.nombre, paciente?.tel, t.motivo, t.fecha].join(' ').toLocaleLowerCase('es');
      return coincideEstado && deLaProfesional(t) && (!busqueda || texto.includes(busqueda));
    });
    const ordenar = (a, b) => a.fecha.localeCompare(b.fecha) || a.hora.localeCompare(b.hora);
    const th = filtrados.filter(t => t.fecha === hoyStr).sort(ordenar);
    const tp = filtrados.filter(t => t.fecha > hoyStr).sort(ordenar);
    const turnosHoy = turnos.filter(t => t.fecha === hoyStr && t.estado === 'activo' && deLaProfesional(t));
    const turnosSemana = turnos.filter(t => t.fecha >= hoyStr && parseDate(t.fecha) <= proxFin && t.estado === 'activo' && deLaProfesional(t));

    document.getElementById('s-hoy').textContent = turnosHoy.length;
    document.getElementById('s-sem').textContent = turnosSemana.length;
 
    const conA = pacientes.filter(p => (p.ausencias || 0) >= 2);
    document.getElementById('ausencias-alerta').innerHTML = conA.length ?
      '<div class="alert-banner alert-banner--warn" role="note"><span class="alert-ico">' + icon('alert') + '</span><div><strong>Pacientes con ausencias reiteradas</strong><ul>' + conA.map(p => '<li>' + escapeHtml(p.nombre) + ' — <span class="num">' + p.ausencias + '</span> ausencias</li>').join('') + '</ul></div></div>' :
      '';

    const filtrando = estado !== 'todos' || !!busqueda;
    const vacioHoy = filtrando ?
      emptyState('search', 'Sin coincidencias', 'No hay turnos de hoy que coincidan con estos filtros.') :
      emptyState('clock', 'Día libre de turnos', 'No hay turnos agendados para hoy. Aprovechá para planificar la semana.');
    const vacioProx = filtrando ?
      emptyState('search', 'Sin coincidencias', 'Probá con otro estado o término de búsqueda.') :
      emptyState('calendar', 'Semana despejada', 'Todavía no hay turnos para los próximos 7 días.');
    document.getElementById('lista-hoy').innerHTML = th.length ? th.map(t => cardTurno(t, true)).join('') : vacioHoy;
    document.getElementById('lista-prox').innerHTML = tp.length ? tp.map(t => cardTurno(t, false)).join('') : vacioProx;

    // Panel "Para hacer" y vista en grilla (agendaGrilla.js)
    if (typeof renderParaHacer === 'function') renderParaHacer();
    if (typeof renderAgendaGrilla === 'function') renderAgendaGrilla();
  }
 
function cardTurno(t, esHoy) {
    const pac = pacientes.find(p => p.id === t.pacId);
    const nombre = pac ? pac.nombre : 'Paciente';
    const diff = diffD(t.fecha);
    const needsConfirm = diff === 2 && !t.confirmado && t.estado === 'activo';
    const cancelado = t.estado === 'cancelado';
    const ausente = t.estado === 'ausente';
    const finalizado = cancelado || ausente;
    const confirmado = !!t.confirmado && t.estado === 'activo';
    const linkRecordatorio = linkWhatsAppTurno(t, 'recordatorio');
    const linkConfirmar = linkWhatsAppTurno(t, 'confirmar');
    const linkEmail = linkEmailTurno(t);
 
    const badge = cancelado ? '<span class="badge b-cancel">Cancelado</span>' :
      ausente ? '<span class="badge b-red">' + icon('userX') + 'No asistió</span>' :
      t.confirmado ? '<span class="badge b-ok">' + icon('check') + 'Confirmado</span>' :
      (needsConfirm ? '<span class="badge b-pend">' + icon('alert') + 'Confirmar</span>' : (esHoy ? '<span class="badge b-info badge-dot">Hoy</span>' : '<span class="badge b-neutral badge-dot">Sin confirmar</span>'));
    const fechaLine = esHoy ? '' : '<span class="turno-fecha">' + parseDate(t.fecha).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' }) + '</span>';
    const recTag = t.recurrente ? '<span class="badge b-purple" title="Turno recurrente">' + icon('repeat') + escapeHtml(t.recurrente) + '</span>' : '';
    const estadoClase = cancelado ? 'is-cancelado' : ausente ? 'is-ausente' : confirmado ? 'is-confirmado' : needsConfirm ? 'is-pendiente' : 'is-activo';

    return '<article class="card turno-card ' + estadoClase + (finalizado ? ' card-cancelado' : '') + (confirmado ? ' turno-confirmado' : '') + '">' +
      '<div class="turno-main">' +
        '<div class="turno-time"><span class="turno-hora">' + escapeHtml(t.hora) + '<small>hs</small></span>' + fechaLine + '</div>' +
        '<div class="turno-body">' +
          '<div class="turno-head"><div class="turno-paciente">' + escapeHtml(nombre) + '</div><div class="turno-badges">' + recTag + badge + '</div></div>' +
          '<div class="turno-motivo">' + icon('stethoscope') + escapeHtml(t.motivo || 'Sin motivo') + (typeof chipProfesional === 'function' ? chipProfesional(t) : '') + '</div>' +
        '</div>' +
      '</div>' +
      (!finalizado ?
        '<div class="turno-actions"><a class="btn-wa' + (needsConfirm ? ' btn-wa-orange' : '') + '" href="' + linkRecordatorio + '" target="_blank" rel="noopener noreferrer" aria-label="Abrir recordatorio de WhatsApp para ' + escapeHtml(nombre) + '">' + icon('message') + 'WhatsApp</a>' + (linkEmail ? '<a class="btn-email" href="' + escapeHtml(linkEmail) + '" target="_blank" rel="noopener noreferrer" aria-label="Preparar recordatorio en Gmail para ' + escapeHtml(nombre) + '">' + icon('mail') + 'Email</a>' : '') + (needsConfirm ? '<a class="btn-wa btn-wa-orange" href="' + linkConfirmar + '" target="_blank" rel="noopener noreferrer">' + icon('checkCircle') + 'Confirmar</a>' : '') + '<span class="turno-actions-sep"></span>' + (!t.confirmado ? '<button class="btn" onclick="marcarConfirmado(' + t.id + ')">' + icon('check') + 'Confirmó</button>' : '') + ' <button class="btn" onclick="marcarCancelado(' + t.id + ')">' + icon('x') + 'Cancelar</button>' + ' <button class="btn btn-red" onclick="marcarAusente(' + t.id + ')">' + icon('userX') + 'No asistió</button>' + ' <button class="btn" onclick="reprogramarTurno(' + t.id + ')">' + icon('reschedule') + 'Reprogramar</button>' + (pac ? '<button class="btn btn-ghost" onclick="abrirDetalle(' + pac.id + ')">' + icon('file') + 'Ver ficha</button>' : '') + '</div>' :
        '<div class="turno-actions"><span class="turno-actions-sep"></span><button class="btn btn-del" onclick="eliminarTurno(' + t.id + ')">' + icon('trash') + 'Eliminar</button></div>'
      ) + '</article>';
  }

  async function marcarConfirmado(id) {
    const t = turnos.find(x => x.id === id);
    if (t) {
      t.confirmado = true;
      if (!await save()) return;
      renderAll();
    }
  }
 
  async function marcarCancelado(id) {
    if (!confirm('¿Marcar como cancelado? No se registrará como ausencia.')) return;
    const t = turnos.find(x => x.id === id);
    if (t) {
      t.estado = 'cancelado';
      if (!await save()) return;
      renderAll();
    }
  }
 
  async function marcarAusente(id) {
    if (!confirm('¿El paciente no se presentó sin avisar? Se sumará una ausencia a su historial.')) return;
    const t = turnos.find(x => x.id === id);
    if (t) {
      t.estado = 'ausente';
      const pac = pacientes.find(p => p.id === t.pacId);
      if (pac) pac.ausencias = (pac.ausencias || 0) + 1;
      if (!await save()) return;
      renderAll();
    }
  }
 
  async function eliminarTurno(id) {
    if (!confirm('¿Eliminar turno?')) return;
    try {
      await AppState.eliminarTurno(id);
    } catch (e) {
      mostrarError('No se pudo eliminar el turno. Revisá tu conexión e intentá de nuevo.');
      return;
    }
    renderAll();
  }