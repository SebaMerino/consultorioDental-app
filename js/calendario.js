// ==========================================
// GESTIÓN DE CALENDARIO MENSAL
// ==========================================

function renderCalendario() {
    if (typeof renderFiltroProfesional === 'function') renderFiltroProfesional();
    const conProf = typeof hayVariasProfesionales === 'function' && hayVariasProfesionales();
    const visibles = typeof filtrarPorProfesional === 'function' ? filtrarPorProfesional(turnos) : turnos;
    document.getElementById('cal-tit').textContent = MESES[calMes] + ' ' + calAnio;
    document.getElementById('cal-labels').innerHTML = DIASC.map(d => '<div class="cal-day-label">' + d + '</div>').join('');
    
    const primer = new Date(calAnio, calMes, 1);
    const ultimo = new Date(calAnio, calMes + 1, 0);
    let cells = '';
    
    for (let i = 0; i < primer.getDay(); i++) {
      cells += '<div></div>';
    }
    
    for (let d = 1; d <= ultimo.getDate(); d++) {
      const ds = calAnio + '-' + String(calMes + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
      const esH = ds === hoyStr;
      const esSel = ds === calSel;
      const bloq = !esHabilidado(ds);
      const delDia = visibles.filter(t => t.fecha === ds && t.estado !== 'cancelado' && t.estado !== 'ausente');
      let dot = '';
      if (delDia.length && conProf) {
        // Un puntito del color de cada profesional con turnos ese día.
        const ids = [...new Set(delDia.map(t => turnoSinProfesionalVisible(t) ? 'sin' : t.profesionalId))].slice(0, 4);
        dot = '<div class="cal-dots">' + ids.map(id => '<span class="cal-dot"' + (id === 'sin' ? '' : ' style="background:' + colorProfesional(id) + '"') + '></span>').join('') + '</div>';
      } else if (delDia.length) {
        dot = '<div class="cal-dot"></div>';
      }
      
      let cls = 'cal-cell';
      if (esSel) cls += ' cal-sel';
      else if (esH) cls += ' cal-today';
      else if (bloq) cls += ' cal-bloq';
      
      cells += '<button type="button" class="' + cls + '" onclick="calSel=\'' + ds + '\';renderCalendario()"' + (esSel ? ' aria-pressed="true"' : '') + ' aria-label="' + d + ' de ' + MESES[calMes] + (dot ? ', con turnos' : '') + (bloq ? ', no laborable' : '') + '">' + d + dot + '</button>';
    }
    
    document.getElementById('cal-grid').innerHTML = cells;
    
    const dt = visibles.filter(t => t.fecha === calSel && t.estado !== 'cancelado' && t.estado !== 'ausente').sort((a, b) => a.hora.localeCompare(b.hora));
    const lbl = parseDate(calSel).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
    
    const bloqInfo = esBloqueado(calSel) ?
      '<div class="alert-banner alert-banner--danger" role="note"><span class="alert-ico">' + icon('x') + '</span><div><strong>Día bloqueado</strong>' + escapeHtml(config.bloqueados.find(b => b.fecha === calSel)?.motivo || 'Sin motivo') + '</div></div>' :
      (!esHabilidado(calSel) ? '<div class="alert-banner alert-banner--neutral" role="note"><span class="alert-ico">' + icon('calendar') + '</span><div><strong>Día no laborable</strong>Fuera de los días de atención configurados.</div></div>' : '');

    document.getElementById('cal-detalle').innerHTML = '<div class="sec">' + lbl + '</div>' + bloqInfo + (dt.length ? dt.map(t => cardTurno(t, calSel === hoyStr)).join('') : emptyState('calendar', 'Sin turnos este día', 'Elegí otra fecha o agendá un turno nuevo.'));
  }
  
  function calNav(d) {
    calMes += d;
    if (calMes > 11) {
      calMes = 0;
      calAnio++;
    }
    if (calMes < 0) {
      calMes = 11;
      calAnio--;
    }
    renderCalendario();
  }