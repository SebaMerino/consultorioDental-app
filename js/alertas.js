// ==========================================
// GESTIÓN Y RENDERIZADO DE ALERTAS
// ==========================================

function renderAlertas() {
    if (typeof renderFiltroProfesional === 'function') renderFiltroProfesional();
    // El filtro "Profesional" sólo afecta los avisos de turnos; las
    // ausencias y los cumpleaños son del paciente.
    const turnosVista = typeof filtrarPorProfesional === 'function' ? filtrarPorProfesional(turnos) : turnos;
    const th = turnosVista.filter(t => t.fecha === hoyStr && t.estado !== 'cancelado' && t.estado !== 'ausente').sort((a, b) => a.hora.localeCompare(b.hora));
    const c2 = turnosVista.filter(t => diffD(t.fecha) === 2 && !t.confirmado && t.estado !== 'cancelado' && t.estado !== 'ausente');
    const conA = pacientes.filter(p => (p.ausencias || 0) >= 2);

    // 1. Panel de turnos programados para el día de hoy
    document.getElementById('alerta-hoy').innerHTML = th.length ?
      th.map(t => {
        const pac = pacientes.find(p => p.id === t.pacId);
        const nombre = pac ? pac.nombre : 'Paciente';
        return '<div class="card turno-card ' + (t.confirmado ? 'is-confirmado' : 'is-activo') + '"><div class="alert-item">' +
          '<div class="avatar ' + avatarTone(nombre) + '" aria-hidden="true">' + escapeHtml(initials(nombre)) + '</div>' +
          '<div class="alert-item-body">' +
            '<div class="alert-item-title"><span class="num">' + escapeHtml(t.hora) + 'hs</span>' + escapeHtml(nombre) + '</div>' +
            '<div class="alert-item-meta">' + escapeHtml(t.motivo || 'Sin motivo') + ' · ' + (t.confirmado ? '<span class="badge b-ok">' + icon('check') + 'Confirmado</span>' : '<span class="badge b-neutral badge-dot">Sin confirmar</span>') + '</div>' +
            '<div class="turno-actions">' +
            (!t.confirmado ? '<button class="btn" onclick="marcarConfirmado(' + t.id + ')">' + icon('check') + 'Confirmó</button>' : '') +
            '<button class="btn btn-red" onclick="marcarAusente(' + t.id + ')">' + icon('userX') + 'No asistió</button>' +
            '</div>' +
          '</div>' +
        '</div></div>';
      }).join('') :
      emptyState('clock', 'Sin turnos hoy', 'No hay pacientes agendados para hoy.');

    // 2. Panel de confirmaciones pendientes (Turnos a 48 hs de antelación)
    document.getElementById('alerta-confirm').innerHTML = c2.length ?
      c2.map(t => {
        const pac = pacientes.find(p => p.id === t.pacId);
        const nombre = pac ? pac.nombre : 'Paciente';
        const linkRecordatorio = linkWhatsAppTurno(t, 'recordatorio');
        const linkConfirmar = linkWhatsAppTurno(t, 'confirmar');
        const linkEmail = linkEmailTurno(t);

        return '<div class="card turno-card is-pendiente"><div class="alert-item">' +
          '<div class="avatar ' + avatarTone(nombre) + '" aria-hidden="true">' + escapeHtml(initials(nombre)) + '</div>' +
          '<div class="alert-item-body">' +
            '<div class="alert-item-title">' + escapeHtml(nombre) + '</div>' +
            '<div class="alert-item-meta">' + parseDate(t.fecha).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' }) + ' · <span class="num">' + escapeHtml(t.hora) + 'hs</span></div>' +
            '<div class="turno-actions">' +
              '<a class="btn-wa btn-wa-orange" href="' + linkRecordatorio + '" target="_blank" rel="noopener noreferrer">' + icon('message') + 'WhatsApp</a>' +
              (linkEmail ? '<a class="btn-email" href="' + escapeHtml(linkEmail) + '" target="_blank" rel="noopener noreferrer">' + icon('mail') + 'Email</a>' : '') +
              '<a class="btn-wa" href="' + linkConfirmar + '" target="_blank" rel="noopener noreferrer">' + icon('checkCircle') + 'Confirmar</a>' +
              '<span class="turno-actions-sep"></span>' +
              '<button class="btn" onclick="marcarConfirmado(' + t.id + ')">' + icon('check') + 'Confirmó</button>' +
              '<button class="btn btn-red" onclick="marcarCancelado(' + t.id + ')">' + icon('x') + 'Cancelar</button>' +
            '</div>' +
          '</div>' +
        '</div></div>';
      }).join('') :
      emptyState('checkCircle', 'Todo confirmado', 'No hay turnos esperando confirmación en los próximos 2 días.');

    // 3. Panel de control para pacientes con ausencias reiteradas
    document.getElementById('alerta-ausencias').innerHTML = conA.length ?
      conA.map(p =>
        '<div class="card turno-card is-ausente">' +
          '<div class="alert-item" style="align-items:center">' +
            '<div class="avatar ' + avatarTone(p.nombre) + '" aria-hidden="true">' + escapeHtml(initials(p.nombre)) + '</div>' +
            '<div class="alert-item-body">' +
              '<div class="alert-item-title">' + escapeHtml(p.nombre) + '</div>' +
              '<div class="alert-item-meta"><span class="badge b-red">' + icon('userX') + p.ausencias + ' ausencia' + (p.ausencias > 1 ? 's' : '') + ' sin avisar</span></div>' +
            '</div>' +
            '<button class="btn" onclick="resetAusencias(' + p.id + ')">' + icon('reschedule') + 'Resetear</button>' +
          '</div>' +
        '</div>'
      ).join('') :
      emptyState('checkCircle', 'Sin ausencias reiteradas', 'Ningún paciente acumula 2 o más inasistencias.');

    // 4. Recordatorios por email de los turnos de mañana
    if (typeof renderRecordatoriosEmail === 'function') renderRecordatoriosEmail();

    // 5. Cumpleaños de hoy y de los próximos días
    if (typeof renderCumpleanos === 'function') renderCumpleanos();
  }

  async function resetAusencias(pid) {
    const p = pacientes.find(x => x.id === pid);
    if (p) {
      p.ausencias = 0;
      if (!await save()) return;
      renderAll();
    }
  }