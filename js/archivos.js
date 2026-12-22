// ==========================================
// ARCHIVOS CLÍNICOS (radiografías, fotos, estudios, documentos)
// ------------------------------------------
// Los archivos se guardan en el bucket privado "adjuntos" de Supabase
// Storage, dentro de la carpeta {user_id}/{paciente_id}/. Cada archivo
// se registra además como asiento "adjunto" de la historia clínica,
// con su huella SHA-256: queda fechado, con autor, y no se puede
// borrar (se anula con motivo). Ver supabase/migracion_archivos_y_emails.sql.
// ==========================================

const ADJ_BUCKET = 'adjuntos';
const ADJ_MAX_BYTES = 20 * 1024 * 1024;
const ADJ_TIPOS = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
};
const ADJ_CATEGORIAS = {
  radiografia: 'Radiografía',
  foto: 'Foto clínica',
  estudio: 'Estudio / informe',
  consentimiento: 'Consentimiento',
  receta: 'Receta / orden',
  otro: 'Otro'
};

// Archivos ya descargados en esta sesión: path -> URL blob
const adjCache = new Map();

function archivosDisponibles() {
  return hcDisponible && extrasDisponibles;
}

function extensionDe(nombre) {
  const m = String(nombre || '').toLowerCase().match(/\.([a-z0-9]+)$/);
  return m ? m[1] : '';
}

function esImagenAdj(c) {
  return /^image\//.test(c.mime || '');
}

function fmtTamano(bytes) {
  if (!bytes && bytes !== 0) return '';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1).replace('.', ',') + ' MB';
}

async function huellaSha256(file) {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function nombreSeguro(nombre) {
  const ext = extensionDe(nombre);
  const base = String(nombre || 'archivo').replace(/\.[^.]+$/, '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'archivo';
  return base + (ext ? '.' + ext : '');
}

function adjuntosDePaciente(pacienteId) {
  return asientosDePaciente(pacienteId)
    .filter(h => h.tipo === 'adjunto')
    .sort((a, b) => String(b.fecha_atencion).localeCompare(String(a.fecha_atencion)) || b.id - a.id);
}

// ------------------------------------------
// Subida
// ------------------------------------------

function abrirSelectorArchivos(conCamara) {
  const input = document.getElementById(conCamara ? 'adj-camara' : 'adj-input');
  if (input) input.click();
}

function onArchivosElegidos(input) {
  const files = Array.from(input.files || []);
  input.value = '';
  if (files.length) subirArchivos(files);
}

function onDropArchivos(event) {
  event.preventDefault();
  const zona = document.getElementById('adj-drop');
  if (zona) zona.classList.remove('is-over');
  const files = Array.from((event.dataTransfer && event.dataTransfer.files) || []);
  if (files.length) subirArchivos(files);
}

function onDragArchivos(event, entrando) {
  event.preventDefault();
  const zona = document.getElementById('adj-drop');
  if (zona) zona.classList.toggle('is-over', entrando);
}

async function subirArchivos(files) {
  const p = pacientes.find(x => x.id === detPacId);
  if (!p) return;
  if (!archivosDisponibles()) {
    mostrarError('Para subir archivos hay que aplicar supabase/migracion_archivos_y_emails.sql en Supabase.');
    return;
  }
  const user = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
  if (!user) return;

  const categoria = document.getElementById('adj-categoria').value || 'otro';
  const fecha = document.getElementById('adj-fecha').value || hoyStr;
  const nota = document.getElementById('adj-nota').value.trim();
  const estado = document.getElementById('adj-estado');

  const rechazados = [];
  const validos = files.filter(f => {
    const ext = extensionDe(f.name);
    if (!ADJ_TIPOS[ext]) {
      rechazados.push(f.name + ' (formato no permitido)');
      return false;
    }
    if (f.size > ADJ_MAX_BYTES) {
      rechazados.push(f.name + ' (supera 20 MB)');
      return false;
    }
    return true;
  });

  let subidos = 0;
  for (let i = 0; i < validos.length; i++) {
    const f = validos[i];
    const ext = extensionDe(f.name);
    if (estado) estado.textContent = 'Subiendo ' + (i + 1) + ' de ' + validos.length + ': ' + f.name + '…';

    let sha256 = '';
    try {
      sha256 = await huellaSha256(f);
    } catch (e) {
      sha256 = '';
    }

    const path = user.id + '/' + p.id + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '-' + nombreSeguro(f.name);
    const { error: errorSubida } = await supabaseClient.storage
      .from(ADJ_BUCKET)
      .upload(path, f, { contentType: ADJ_TIPOS[ext], upsert: false, cacheControl: '3600' });

    if (errorSubida) {
      console.error('Error subiendo archivo:', errorSubida.message);
      rechazados.push(f.name + ' (no se pudo subir)');
      continue;
    }

    const asiento = await registrarAsiento(p, 'adjunto', {
      path,
      nombre: f.name,
      mime: ADJ_TIPOS[ext],
      tamano: f.size,
      categoria,
      nota,
      sha256
    }, fecha);
    if (asiento) subidos++;
  }

  if (estado) estado.textContent = '';
  document.getElementById('adj-nota').value = '';
  if (subidos) mostrarMensaje(subidos === 1 ? 'Archivo guardado en la ficha' : subidos + ' archivos guardados en la ficha', 'success');
  if (rechazados.length) mostrarError('No se guardaron: ' + rechazados.join(', ') + '. Formatos permitidos: png, jpg, jpeg, pdf, doc, docx, xls, xlsx.');
  renderArchivos();
}

// ------------------------------------------
// Descarga y visualización
// ------------------------------------------

async function urlAdjunto(path) {
  if (adjCache.has(path)) return adjCache.get(path);
  const { data, error } = await supabaseClient.storage.from(ADJ_BUCKET).download(path);
  if (error || !data) {
    console.error('Error descargando archivo:', error && error.message);
    return null;
  }
  const url = URL.createObjectURL(data);
  adjCache.set(path, url);
  return url;
}

async function cargarMiniaturas() {
  const imgs = document.querySelectorAll('#dp-archivos img[data-path]');
  for (const img of imgs) {
    const url = await urlAdjunto(img.dataset.path);
    if (url && img.isConnected) {
      img.src = url;
      img.closest('.adj-thumb').classList.add('is-loaded');
    }
  }
}

async function verAdjunto(asientoId) {
  const h = historiaClinica.find(x => x.id === asientoId);
  if (!h) return;
  const c = h.contenido || {};
  const url = await urlAdjunto(c.path);
  if (!url) {
    mostrarError('No se pudo abrir el archivo. Revisá tu conexión e intentá de nuevo.');
    return;
  }
  if (esImagenAdj(c)) {
    const visor = document.getElementById('adj-visor');
    document.getElementById('adj-visor-img').src = url;
    document.getElementById('adj-visor-img').alt = c.nombre || '';
    document.getElementById('adj-visor-titulo').textContent = (ADJ_CATEGORIAS[c.categoria] || 'Archivo') + ' · ' + (c.nombre || '') + ' · ' + fmtFecha(h.fecha_atencion);
    document.getElementById('adj-visor-descargar').onclick = () => descargarAdjunto(asientoId);
    visor.hidden = false;
    visor.focus();
  } else if (c.mime === 'application/pdf') {
    window.open(url, '_blank', 'noopener');
  } else {
    descargarAdjunto(asientoId);
  }
}

function cerrarVisorAdjunto() {
  const visor = document.getElementById('adj-visor');
  if (visor) visor.hidden = true;
}

async function descargarAdjunto(asientoId) {
  const h = historiaClinica.find(x => x.id === asientoId);
  if (!h) return;
  const c = h.contenido || {};
  const url = await urlAdjunto(c.path);
  if (!url) {
    mostrarError('No se pudo descargar el archivo.');
    return;
  }
  const a = document.createElement('a');
  a.href = url;
  a.download = c.nombre || 'archivo';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function liberarArchivosEnMemoria() {
  adjCache.forEach(url => URL.revokeObjectURL(url));
  adjCache.clear();
}

// ------------------------------------------
// Render de la pestaña
// ------------------------------------------

function iconoArchivo(c) {
  const ext = extensionDe(c.nombre).toUpperCase() || 'ARCH';
  return '<span class="adj-ext adj-ext-' + escapeHtml(extensionDe(c.nombre)) + '">' + escapeHtml(ext) + '</span>';
}

function renderArchivos() {
  const cont = document.getElementById('dp-archivos');
  if (!cont) return;
  const fecha = document.getElementById('adj-fecha');
  if (fecha && !fecha.value) fecha.value = hoyStr;

  const panel = document.getElementById('adj-panel');
  if (!archivosDisponibles()) {
    if (panel) panel.hidden = true;
    cont.innerHTML = emptyState('alert', 'Archivos no activados', 'Aplicá supabase/migracion_archivos_y_emails.sql en Supabase para guardar radiografías y fotos en la ficha.');
    return;
  }
  if (panel) panel.hidden = false;

  const lista = adjuntosDePaciente(detPacId);
  const vigentes = lista.filter(h => !anulacionDe(h.id));
  const anulados = lista.filter(h => anulacionDe(h.id));

  if (!lista.length) {
    cont.innerHTML = emptyState('file', 'Sin archivos todavía', 'Subí radiografías, fotos o estudios: quedan guardados en la historia clínica.');
    return;
  }

  const tarjeta = h => {
    const c = h.contenido || {};
    const anulacion = anulacionDe(h.id);
    const thumb = esImagenAdj(c) ?
      '<img alt="" data-path="' + escapeHtml(c.path) + '">' : iconoArchivo(c);
    return '<li class="adj-card' + (anulacion ? ' is-anulado' : '') + '">' +
      '<button type="button" class="adj-thumb' + (esImagenAdj(c) ? '' : ' is-doc') + '" onclick="verAdjunto(' + h.id + ')" aria-label="Ver ' + escapeHtml(c.nombre || 'archivo') + '">' + thumb + '</button>' +
      '<div class="adj-body">' +
      '<span class="badge ' + (c.categoria === 'radiografia' ? 'b-blue' : 'b-neutral') + '">' + escapeHtml(ADJ_CATEGORIAS[c.categoria] || 'Archivo') + '</span>' +
      '<div class="adj-name" title="' + escapeHtml(c.nombre || '') + '">' + escapeHtml(c.nombre || 'archivo') + '</div>' +
      '<div class="adj-meta">' + fmtFecha(h.fecha_atencion) + ' · ' + escapeHtml(fmtTamano(c.tamano)) + '</div>' +
      (c.nota ? '<div class="adj-nota">' + escapeHtml(c.nota) + '</div>' : '') +
      (anulacion ? '<div class="hc-anulado-motivo">Anulado: ' + escapeHtml((anulacion.contenido || {}).motivo || '') + '</div>' : '') +
      '<div class="adj-actions">' +
      '<button type="button" class="hc-anular adj-btn" onclick="descargarAdjunto(' + h.id + ')">Descargar</button>' +
      (!anulacion ? '<button type="button" class="hc-anular" onclick="anularAsientoHC(' + h.id + ')">Anular</button>' : '') +
      '</div></div></li>';
  };

  cont.innerHTML =
    '<ul class="adj-grid">' + vigentes.map(tarjeta).join('') + '</ul>' +
    (anulados.length ? '<details class="adj-anulados"><summary>Archivos anulados (' + anulados.length + ')</summary><ul class="adj-grid">' + anulados.map(tarjeta).join('') + '</ul></details>' : '');
  cargarMiniaturas();
}
