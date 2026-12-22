// ==========================================
// RENDERS DE ESTADÍSTICAS (Dashboard)
// ==========================================

function renderDashboard() {
    const ahora = new Date();
    const mesAct = ahora.getMonth();
    const anioAct = ahora.getFullYear();
    
    // Filtros de turnos activos y cancelados del mes en curso
    const turnosMes = turnos.filter(t => {
      const d = parseDate(t.fecha);
      return d.getMonth() === mesAct && d.getFullYear() === anioAct && t.estado !== 'cancelado';
    });
    
    const canceladosMes = turnos.filter(t => {
      const d = parseDate(t.fecha);
      return d.getMonth() === mesAct && d.getFullYear() === anioAct && t.estado === 'cancelado';
    });
    
    // Cálculo de ingresos cobrados en el mes actual
    const ingresosMes = pacientes.reduce((acc, p) => acc + p.pagos.filter(pg => {
      const fechaPago = String(pg.fecha || '');
      return pg.tipo === 'cobro' && fechaPago.slice(0, 7) === anioAct + '-' + String(mesAct + 1).padStart(2, '0');
    }).reduce((a, pg) => a + (Number(pg.monto) || 0), 0), 0);
    
    // Sumatoria total de inasistencias históricas registradas
    const ausMes = pacientes.reduce((acc, p) => acc + (p.ausencias || 0), 0);
    
    document.getElementById('d-turnos').textContent = turnosMes.length;
    document.getElementById('d-ingresos').textContent = fmtMonto(ingresosMes);
    document.getElementById('d-cancelados').textContent = canceladosMes.length;
    document.getElementById('d-ausentes').textContent = ausMes;

    // Indicadores visuales de tendencia contra el mes anterior (sólo lectura)
    const prev = new Date(anioAct, mesAct - 1, 1);
    const mesPrev = prev.getMonth();
    const anioPrev = prev.getFullYear();
    const clavePrev = anioPrev + '-' + String(mesPrev + 1).padStart(2, '0');
    const turnosPrev = turnos.filter(t => {
      const d = parseDate(t.fecha);
      return d.getMonth() === mesPrev && d.getFullYear() === anioPrev && t.estado !== 'cancelado';
    }).length;
    const canceladosPrev = turnos.filter(t => {
      const d = parseDate(t.fecha);
      return d.getMonth() === mesPrev && d.getFullYear() === anioPrev && t.estado === 'cancelado';
    }).length;
    const ingresosPrev = pacientes.reduce((acc, p) => acc + p.pagos.filter(pg => pg.tipo === 'cobro' && String(pg.fecha || '').slice(0, 7) === clavePrev)
      .reduce((a, pg) => a + (Number(pg.monto) || 0), 0), 0);
    pintarTendencia('d-turnos-trend', turnosMes.length, turnosPrev, false);
    pintarTendencia('d-ingresos-trend', ingresosMes, ingresosPrev, false);
    pintarTendencia('d-cancelados-trend', canceladosMes.length, canceladosPrev, true);
    
    // Estructuración del histórico de los últimos 6 meses para las gráficas
    const meses6 = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(anioAct, mesAct - i, 1);
      meses6.push({
        m: d.getMonth(),
        a: d.getFullYear(),
        label: MESES[d.getMonth()].slice(0, 3)
      });
    }
    
    // Valores máximos de referencia para escalar las barras proporcionalmente
    const maxT = Math.max(1, ...meses6.map(({ m, a }) => turnos.filter(t => {
      const d = parseDate(t.fecha);
      return d.getMonth() === m && d.getFullYear() === a && t.estado !== 'cancelado';
    }).length));
    
    const maxI = Math.max(1, ...meses6.map(({ m, a }) => pacientes.reduce((acc, p) => acc + p.pagos.filter(pg => pg.tipo === 'cobro' && pg.fecha.startsWith(a + '-' + String(m + 1).padStart(2, '0'))).reduce((a2, pg) => a2 + pg.monto, 0), 0)));
    
    // Renderizado del gráfico de barras para Turnos Atendidos
    document.getElementById('chart-turnos').innerHTML = meses6.map(({ m, a, label }, i) => {
      const cnt = turnos.filter(t => {
        const d = parseDate(t.fecha);
        return d.getMonth() === m && d.getFullYear() === a && t.estado !== 'cancelado';
      }).length;
      const h = Math.round((cnt / maxT) * 72) + 4;
      return '<div class="chart-bar-col" title="' + label + ': ' + cnt + ' turnos"><div class="chart-val">' + cnt + '</div><div class="chart-bar' + (i === 5 ? ' highlight' : '') + '" style="height:' + h + 'px"></div><div class="chart-label">' + label + '</div></div>';
    }).join('');
    
    // Renderizado del gráfico de barras para Ingresos Mensuales
    document.getElementById('chart-ingresos').innerHTML = meses6.map(({ m, a, label }, i) => {
      const ing = pacientes.reduce((acc, p) => acc + p.pagos.filter(pg => {
        const fechaPago = String(pg.fecha || '');
        return pg.tipo === 'cobro' && fechaPago.slice(0, 7) === a + '-' + String(m + 1).padStart(2, '0');
      }).reduce((a2, pg) => a2 + (Number(pg.monto) || 0), 0), 0);
      const h = Math.round((ing / maxI) * 72) + 4;
      return '<div class="chart-bar-col" title="' + label + ': ' + fmtMonto(ing) + '"><div class="chart-val chart-val--sm">' + (ing > 0 ? fmtMontoCorto(ing) : '') + '</div><div class="chart-bar' + (i === 5 ? ' highlight' : '') + '" style="height:' + h + 'px"></div><div class="chart-label">' + label + '</div></div>';
    }).join('');
    
    // Top 5 de tratamientos más recurrentes (frecuencias)
    const freq = {};
    pacientes.forEach(p => tratamientosVigentes(p).forEach(t => {
      const k = t.nombre.toLowerCase();
      freq[k] = (freq[k] || 0) + 1;
    }));
    const sorted = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 5);
    
    const maxFreq = sorted.length ? sorted[0][1] : 1;
    document.getElementById('d-tratamientos').innerHTML = sorted.length ? 
      sorted.map(([n, c], i) => '<div class="rank-row"><span class="rank-pos">' + (i + 1) + '</span><div class="rank-body"><div class="rank-name"><span>' + escapeHtml(n) + '</span><span class="num">' + c + ' vez' + (c > 1 ? 'es' : '') + '</span></div><div class="rank-bar"><i style="width:' + Math.max(6, Math.round((c / maxFreq) * 100)) + '%"></i></div></div></div>').join('') :
      emptyState('clipboard', 'Sin tratamientos aún', 'El ranking se arma con los tratamientos que registres en cada ficha.');
      
    // Listado de pacientes con saldos deudores activos
    const conDeuda = pacientes.filter(p => calcDeuda(p) > 0).sort((a, b) => calcDeuda(b) - calcDeuda(a));
    
    document.getElementById('d-deudas').innerHTML = conDeuda.length ? 
      conDeuda.map(p => '<div class="debt-row" role="button" tabindex="0" onclick="abrirDetalle(' + p.id + ');switchDetTab(\'pagos\')" onkeydown="if(event.key===\'Enter\'){abrirDetalle(' + p.id + ');switchDetTab(\'pagos\')}"><span class="avatar avatar-sm ' + avatarTone(p.nombre) + '" aria-hidden="true">' + escapeHtml(initials(p.nombre)) + '</span><span class="rank-body">' + escapeHtml(p.nombre) + '</span><span class="badge b-red">' + fmtMonto(calcDeuda(p)) + '</span></div>').join('') :
      emptyState('checkCircle', 'Sin deudas pendientes', 'Todas las cuentas de tus pacientes están al día.');
  }
  // Chip de tendencia (% vs. mes anterior). invertir=true cuando subir es malo.
  function pintarTendencia(id, actual, anterior, invertir) {
    const el = document.getElementById(id);
    if (!el) return;
    if (!anterior && !actual) {
      el.className = 'stat-trend';
      el.innerHTML = '';
      return;
    }
    if (!anterior) {
      el.className = 'stat-trend is-flat';
      el.innerHTML = icon('sparkles') + 'Nuevo';
      el.title = 'Sin datos el mes anterior';
      return;
    }
    const pct = Math.round(((actual - anterior) / anterior) * 100);
    const sube = pct > 0;
    const bueno = invertir ? !sube : sube;
    el.className = 'stat-trend ' + (pct === 0 ? 'is-flat' : bueno ? 'is-up' : 'is-down');
    el.innerHTML = (pct === 0 ? icon('minus') : icon(sube ? 'trendUp' : 'trendDown')) + Math.abs(pct) + '%';
    el.title = 'Comparado con el mes anterior';
  }

  // Monto compacto para etiquetas de gráfico ($12,5k / $1,2M)
  function fmtMontoCorto(n) {
    const v = Number(n) || 0;
    if (v >= 1000000) return '$' + (v / 1000000).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + 'M';
    if (v >= 1000) return '$' + (v / 1000).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + 'k';
    return fmtMonto(v);
  }
