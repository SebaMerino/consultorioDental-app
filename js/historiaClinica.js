// ==========================================
// HISTORIA CLÍNICA INALTERABLE
// ------------------------------------------
// Cada tratamiento y cada cambio del odontograma se registra como un
// asiento nuevo en la tabla historia_clinica (ver
// supabase/migracion_historia_clinica.sql). La base fija la hora, el
// autor y un hash encadenado, y no permite editar ni borrar asientos:
// un error se corrige con un asiento de anulación con motivo.
//
// Si la migración todavía no se aplicó (hcDisponible === false), la
// app sigue funcionando como antes y estas funciones no se usan.
// ==========================================

const HC_TIPOS = {
  tratamiento: 'Tratamiento',
  odontograma: 'Odontograma',
  evolucion: 'Evolución',
  adjunto: 'Archivo',
  anulacion: 'Anulación'
};

function asientosDePaciente(pacienteId) {
  return historiaClinica.filter(h => h.paciente_id === pacienteId);
}

function anulacionDe(asientoId) {
  return historiaClinica.find(h => h.tipo === 'anulacion' && h.anula_id === asientoId) || null;
}

// Arma p.tratamientos a partir de los asientos de la historia clínica
// más los tratamientos viejos (guardados en pacientes.tratamientos).
function aplicarHistoriaClinica(p) {
  const anteriores = (p.tratamientos || []).filter(t => !t.hcId);
  const desdeHC = asientosDePaciente(p.id)
    .filter(h => h.tipo === 'tratamiento')
    .map(h => {
      const c = h.contenido || {};
      const anulacion = anulacionDe(h.id);
      return {
        hcId: h.id,
        fecha: h.fecha_atencion,
        nombre: c.nombre || '',
        nota: c.nota || '',
        tipo: c.tipo || '',
        piezas: Array.isArray(c.piezas) ? c.piezas : [],
        caras: Array.isArray(c.caras) ? c.caras : [],
        registrado: h.created_at,
        autor: h.autor_nombre || '',
        matricula: h.autor_matricula || '',
        anulado: anulacion ? {
          motivo: (anulacion.contenido || {}).motivo || '',
          registrado: anulacion.created_at,
          autor: anulacion.autor_nombre || ''
        } : null
      };
    });
  p.tratamientos = desdeHC.concat(anteriores)
    .sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')) || (b.hcId || 0) - (a.hcId || 0));
}

function tratamientosVigentes(p) {
  return (p.tratamientos || []).filter(t => !t.anulado);
}

async function registrarAsiento(p, tipo, contenido, fechaAtencion, anulaId) {
  const fila = {
    paciente_id: p.id,
    paciente_nombre: p.nombre,
    paciente_dni: p.dni || null,
    tipo,
    fecha_atencion: fechaAtencion || hoyStr,
    contenido: contenido || {},
    autor_nombre: nombreProfesionalActual() || null,
    autor_matricula: config.matricula || null
  };
  if (anulaId) fila.anula_id = anulaId;

  const { data, error } = await supabaseClient
    .from('historia_clinica')
    .insert(fila)
    .select()
    .single();

  if (error) {
    console.error('Error registrando en la historia clínica:', error.message);
    mostrarError('No se pudo registrar en la historia clínica. Revisá tu conexión e intentá de nuevo.');
    return null;
  }

  historiaClinica.push(data);
  aplicarHistoriaClinica(p);
  return data;
}

async function anularAsientoHC(asientoId) {
  const asiento = historiaClinica.find(h => h.id === asientoId);
  if (!asiento || asiento.tipo === 'anulacion' || anulacionDe(asientoId)) return;
  const p = pacientes.find(x => x.id === asiento.paciente_id);
  if (!p) return;

  const motivo = prompt('Motivo de la anulación del asiento #' + asientoId + '.\nEl registro original no se borra: queda tachado junto con este motivo.');
  if (motivo === null) return;
  if (!motivo.trim()) {
    alert('Indicá el motivo de la anulación.');
    return;
  }

  const r = await registrarAsiento(p, 'anulacion', { motivo: motivo.trim() }, hoyStr, asientoId);
  if (!r) return;

  mostrarMensaje(asiento.tipo === 'tratamiento' && (asiento.contenido || {}).piezas ?
    'Asiento anulado. Si cambió el odontograma, corregilo desde la pestaña Odontograma.' :
    'Asiento anulado. El registro original se conserva.', 'success');

  if (detPacId === p.id) {
    renderDetTrats();
    const arch = document.getElementById('det-archivos');
    if (arch && arch.style.display === 'block') renderArchivos();
    const hist = document.getElementById('det-historial');
    if (hist && hist.style.display === 'block') renderHistorialPaciente(p.id);
  }
  renderPacientes();
  renderDashboard();
}

// ------------------------------------------
// Presentación
// ------------------------------------------

function fmtFechaHora(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('es-AR', { dateStyle: 'medium', timeStyle: 'short' });
}

function describirPiezaHC(num, valor) {
  return typeof resumenPieza === 'function' && typeof leerPieza === 'function' ?
    resumenPieza(num, leerPieza(valor)) : JSON.stringify(valor || 'sano');
}

// Texto del asiento, sin HTML (se escapa al mostrarlo)
function describirAsiento(h) {
  const c = h.contenido || {};
  if (h.tipo === 'tratamiento') {
    let txt = c.nombre || 'Tratamiento';
    if (Array.isArray(c.piezas) && c.piezas.length) {
      txt += ' — pieza' + (c.piezas.length > 1 ? 's ' : ' ') + c.piezas.join(', ');
      if (Array.isArray(c.caras) && c.caras.length) txt += ' (' + c.caras.join('') + ')';
    }
    return txt;
  }
  if (h.tipo === 'odontograma') {
    return 'Pieza ' + c.pieza + ': ' + describirPiezaHC(c.pieza, c.antes) + ' → ' + describirPiezaHC(c.pieza, c.despues);
  }
  if (h.tipo === 'adjunto') {
    const cat = typeof ADJ_CATEGORIAS !== 'undefined' ? (ADJ_CATEGORIAS[c.categoria] || 'Archivo') : 'Archivo';
    return cat + ': ' + (c.nombre || 'archivo') + (c.sha256 ? ' (SHA-256 ' + c.sha256.slice(0, 12) + '…)' : '');
  }
  if (h.tipo === 'anulacion') {
    return 'Anula el asiento #' + h.anula_id + '. Motivo: ' + (c.motivo || '');
  }
  return c.texto || c.nota || '';
}

function autorAsiento(h) {
  return (h.autor_nombre || 'Profesional') + (h.autor_matricula ? ' · Mat. ' + h.autor_matricula : '');
}

function htmlHistoriaClinica(pacienteId) {
  const asientos = asientosDePaciente(pacienteId).slice().sort((a, b) => b.id - a.id);
  const encabezado = '<div class="hc-head">' +
    '<div class="sec" style="margin:0">' + icon('shield') + 'Historia clínica inalterable</div>' +
    '<button type="button" class="btn btn-ghost hc-export" onclick="exportarHistoriaClinica(' + pacienteId + ')">' + icon('file') + 'Exportar / imprimir</button>' +
    '</div>' +
    '<p class="hc-note">Cada asiento queda con fecha y hora del servidor, autor y un código de integridad. No se puede editar ni borrar: los errores se corrigen con una anulación.</p>';

  if (!asientos.length) {
    return encabezado + emptyState('clipboard', 'Sin asientos todavía', 'Los tratamientos y cambios del odontograma que registres desde ahora aparecerán acá.');
  }

  return encabezado + '<ol class="hc-list">' + asientos.map(h => {
    const anulado = h.tipo !== 'anulacion' ? anulacionDe(h.id) : null;
    // Sólo quien escribió un asiento lo puede anular (lo controla también la base).
    const esMio = !h.autor_id || h.autor_id === userIdActual();
    const puedeAnular = h.tipo !== 'anulacion' && !anulado && esMio;
    return '<li class="hc-item hc-' + String(h.tipo || '').replace(/[^a-z_]/g, '') + (anulado ? ' is-anulado' : '') + '">' +
      '<div class="hc-item-top">' +
      '<span class="badge ' + (h.tipo === 'anulacion' ? 'b-red' : h.tipo === 'odontograma' ? 'b-blue' : h.tipo === 'adjunto' ? 'b-neutral' : 'b-ok') + '">' + escapeHtml(HC_TIPOS[h.tipo] || h.tipo) + '</span>' +
      '<span class="hc-id num">#' + h.id + '</span>' +
      (anulado ? '<span class="badge b-red">Anulado</span>' : '') +
      (puedeAnular ? '<button type="button" class="hc-anular" onclick="anularAsientoHC(' + h.id + ')">Anular</button>' : '') +
      '</div>' +
      '<div class="hc-text">' + escapeHtml(describirAsiento(h)) + '</div>' +
      ((h.contenido || {}).nota ? '<div class="hc-nota">' + escapeHtml(h.contenido.nota) + '</div>' : '') +
      (anulado ? '<div class="hc-anulado-motivo">Anulado el ' + escapeHtml(fmtFechaHora(anulado.created_at)) + ': ' + escapeHtml((anulado.contenido || {}).motivo || '') + '</div>' : '') +
      '<div class="hc-meta">Atención ' + fmtFecha(h.fecha_atencion) + ' · Registrado ' + escapeHtml(fmtFechaHora(h.created_at)) + ' · ' + escapeHtml(autorAsiento(h)) +
      ' · <span class="num" title="Código de integridad (SHA-256)">' + escapeHtml(String(h.hash || '').slice(0, 12)) + '</span></div>' +
      '</li>';
  }).join('') + '</ol>';
}

// ------------------------------------------
// Exportación (copia para el paciente / impresión a PDF)
// ------------------------------------------

async function exportarHistoriaClinica(pacienteId) {
  const p = pacientes.find(x => x.id === pacienteId);
  if (!p) return;

  // La ventana se abre antes de cualquier await para que el navegador
  // no la bloquee como ventana emergente.
  const win = window.open('', '_blank');
  if (!win) {
    mostrarError('El navegador bloqueó la ventana. Permití ventanas emergentes para exportar la historia clínica.');
    return;
  }
  win.document.write('<p style="font-family:sans-serif">Preparando la historia clínica…</p>');

  let verificacion = null;
  if (hcDisponible) {
    const { data, error } = await supabaseClient.rpc('verificar_historia_clinica');
    if (!error && Array.isArray(data) && data[0]) verificacion = data[0];
  }

  const e = escapeHtml;
  const asientos = asientosDePaciente(p.id).slice().sort((a, b) => a.id - b.id);
  const anteriores = (p.tratamientos || []).filter(t => !t.hcId);
  const od = p.odontograma || {};
  const piezas = Object.keys(od).map(Number).filter(n => typeof PIEZAS_VALIDAS === 'undefined' || PIEZAS_VALIDAS.includes(n)).sort((a, b) => a - b);

  const filaAsiento = h => {
    const anulado = h.tipo !== 'anulacion' ? anulacionDe(h.id) : null;
    return '<tr' + (anulado ? ' class="anulado"' : '') + '>' +
      '<td>#' + h.id + '</td>' +
      '<td>' + e(fmtFecha(h.fecha_atencion)) + '</td>' +
      '<td>' + e(fmtFechaHora(h.created_at)) + '</td>' +
      '<td>' + e(HC_TIPOS[h.tipo] || h.tipo) + '</td>' +
      '<td>' + e(describirAsiento(h)) + ((h.contenido || {}).nota ? '<br><small>' + e(h.contenido.nota) + '</small>' : '') +
      (anulado ? '<br><small><b>ANULADO</b> en el asiento #' + anulado.id + '</small>' : '') + '</td>' +
      '<td>' + e(autorAsiento(h)) + '</td>' +
      '<td class="hash">' + e(String(h.hash || '').slice(0, 16)) + '</td>' +
      '</tr>';
  };

  let integridad;
  if (!hcDisponible) {
    integridad = 'La historia clínica inalterable no está activada en esta cuenta.';
  } else if (!verificacion) {
    integridad = 'No se pudo verificar la integridad en este momento.';
  } else if (verificacion.ok) {
    integridad = 'Integridad verificada: los ' + verificacion.asientos + ' asientos de la cuenta conservan su cadena de códigos SHA-256 sin alteraciones.';
  } else {
    integridad = 'ATENCIÓN: la verificación detectó una alteración a partir del asiento #' + verificacion.primer_error + '.';
  }

  const html = '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Historia clínica — ' + e(p.nombre) + '</title>' +
    '<style>' +
    'body{font-family:"Plus Jakarta Sans",Arial,sans-serif;color:#18211F;margin:32px;font-size:12px;line-height:1.45}' +
    'h1{font-size:20px;margin:0 0 4px}h2{font-size:14px;margin:22px 0 8px;padding-bottom:4px;border-bottom:1.5px solid #17675F;color:#11524C}' +
    '.muted{color:#4B5754}.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:4px 24px}' +
    'table{width:100%;border-collapse:collapse;font-size:11px}th,td{border:1px solid #D8D2C7;padding:5px 6px;text-align:left;vertical-align:top}' +
    'th{background:#EEF6F5}tr.anulado td{text-decoration:line-through;color:#69736F}tr.anulado td small b{text-decoration:none}' +
    '.hash{font-family:monospace;font-size:10px}.box{padding:8px 10px;border:1px solid #D8D2C7;border-radius:6px;background:#F5F3EE}' +
    '.firma{margin-top:48px;display:flex;justify-content:flex-end}.firma div{border-top:1px solid #18211F;padding-top:4px;min-width:240px;text-align:center}' +
    '@media print{body{margin:12mm}button{display:none}}' +
    '</style></head><body>' +
    '<button onclick="window.print()" style="float:right;padding:8px 14px">Imprimir / Guardar PDF</button>' +
    '<h1>Historia clínica odontológica</h1>' +
    '<div class="muted">Profesional: ' + e(config.dra || '') + (config.matricula ? ' · Matrícula ' + e(config.matricula) : '') +
    ' · Emitida el ' + e(fmtFechaHora(new Date().toISOString())) + '</div>' +

    '<h2>Datos del paciente</h2><div class="grid">' +
    '<div><b>Nombre:</b> ' + e(p.nombre) + '</div>' +
    '<div><b>DNI:</b> ' + e(p.dni || '—') + '</div>' +
    '<div><b>Fecha de nacimiento:</b> ' + e(p.nac ? fmtFecha(p.nac) : '—') + '</div>' +
    '<div><b>Teléfono:</b> ' + e(p.tel || '—') + '</div>' +
    '<div><b>Obra social:</b> ' + e(p.obraSocial || 'Particular') + '</div>' +
    '<div><b>Email:</b> ' + e(p.email || '—') + '</div>' +
    '</div>' + (p.obs ? '<p><b>Observaciones:</b> ' + e(p.obs) + '</p>' : '') +

    '<h2>Odontograma — estado actual (notación FDI)</h2>' +
    (piezas.length ? '<table><thead><tr><th>Pieza</th><th>Descripción</th><th>Estado</th></tr></thead><tbody>' +
      piezas.map(n => '<tr><td>' + n + '</td><td>' + e(typeof nombrePieza === 'function' ? nombrePieza(n) : '') + '</td><td>' + e(describirPiezaHC(n, od[n])) + '</td></tr>').join('') +
      '</tbody></table>' : '<p class="muted">Sin hallazgos registrados: todas las piezas figuran sanas.</p>') +

    '<h2>Asientos de la historia clínica</h2>' +
    (asientos.length ? '<table><thead><tr><th>N.º</th><th>Atención</th><th>Registrado</th><th>Tipo</th><th>Detalle</th><th>Profesional</th><th>Código</th></tr></thead><tbody>' +
      asientos.map(filaAsiento).join('') + '</tbody></table>' : '<p class="muted">Sin asientos registrados.</p>') +

    (anteriores.length ? '<h2>Registros anteriores</h2><p class="muted">Cargados antes de activar la historia clínica inalterable: no tienen hora ni autor certificados por el sistema.</p>' +
      '<table><thead><tr><th>Fecha</th><th>Tratamiento</th><th>Notas</th></tr></thead><tbody>' +
      anteriores.map(t => '<tr><td>' + e(fmtFecha(t.fecha)) + '</td><td>' + e(t.nombre) + '</td><td>' + e(t.nota || '') + '</td></tr>').join('') +
      '</tbody></table>' : '') +

    '<h2>Integridad</h2><div class="box">' + e(integridad) + '</div>' +
    '<p class="muted">Documento generado conforme a la Ley 26.529. El paciente es titular de su historia clínica y tiene derecho a recibir esta copia.</p>' +
    '<div class="firma"><div>Firma y sello del profesional</div></div>' +
    '</body></html>';

  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
}
