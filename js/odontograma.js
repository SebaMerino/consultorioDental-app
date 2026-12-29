// ==========================================
// ODONTOGRAMA CLÍNICO (notación FDI)
// ------------------------------------------
// Convención de colores (configurable en las variables --odg-pat y
// --odg-exi de styles.css):
//   AZUL  = patología / prestación a realizar
//   ROJO  = prestación existente / realizada
// Las clases "rojo"/"azul" (sw-rojo, ov-azul, dot-rojo...) nombran el
// grupo: "rojo" = a realizar y "azul" = existente, sea cual sea el color.
//
// Formato guardado en pacientes.odontograma (jsonb):
//   { "16": { "estado": "endodoncia", "caras": { "O": "obturacion", "M": "caries" } } }
// Caras: O (oclusal / incisal), V (vestibular), L (lingual / palatina),
//        M (mesial), D (distal).
// Se siguen leyendo los valores viejos en texto ('caries', 'tratado',
// 'extraccion', 'corona', 'ausente'); se convierten al editar la pieza.
// ==========================================

const DIENTES_SUP_DER = [18, 17, 16, 15, 14, 13, 12, 11];
const DIENTES_SUP_IZQ = [21, 22, 23, 24, 25, 26, 27, 28];
const DIENTES_INF_IZQ = [31, 32, 33, 34, 35, 36, 37, 38];
const DIENTES_INF_DER = [48, 47, 46, 45, 44, 43, 42, 41];
const TEMP_SUP_DER = [55, 54, 53, 52, 51];
const TEMP_SUP_IZQ = [61, 62, 63, 64, 65];
const TEMP_INF_IZQ = [71, 72, 73, 74, 75];
const TEMP_INF_DER = [85, 84, 83, 82, 81];
const PIEZAS_VALIDAS = [].concat(DIENTES_SUP_DER, DIENTES_SUP_IZQ, DIENTES_INF_IZQ, DIENTES_INF_DER,
  TEMP_SUP_DER, TEMP_SUP_IZQ, TEMP_INF_IZQ, TEMP_INF_DER);

const CARAS = ['O', 'V', 'L', 'M', 'D'];

// Herramientas del odontograma: 'cara' se aplica a una superficie,
// 'pieza' a la pieza completa, 'borrar' limpia.
const ODONTO_HERRAMIENTAS = {
  caries: { tipo: 'cara', label: 'Caries', color: 'rojo' },
  obturacion: { tipo: 'cara', label: 'Obturación', color: 'azul' },
  sellante: { tipo: 'cara', label: 'Sellante', color: 'azul' },
  extraccion: { tipo: 'pieza', label: 'Extracción indicada', color: 'rojo' },
  ausente: { tipo: 'pieza', label: 'Ausente / extraída', color: 'azul' },
  endodoncia: { tipo: 'pieza', label: 'Endodoncia', color: 'azul' },
  corona: { tipo: 'pieza', label: 'Corona', color: 'azul' },
  implante: { tipo: 'pieza', label: 'Implante', color: 'azul' },
  sano: { tipo: 'borrar', label: 'Borrar' }
};

const ESTADOS_PIEZA = ['sano', 'extraccion', 'ausente', 'endodoncia', 'corona', 'implante'];

// Prestaciones de la ficha de tratamientos y su efecto en el odontograma
const PRESTACIONES = {
  '': { label: 'Tipo de prestación…' },
  consulta: { label: 'Consulta / control' },
  limpieza: { label: 'Limpieza / profilaxis' },
  caries: { label: 'Diagnóstico de caries', cara: 'caries' },
  obturacion: { label: 'Obturación (resina / amalgama)', cara: 'obturacion' },
  sellante: { label: 'Sellante de fosas y fisuras', cara: 'sellante' },
  endodoncia: { label: 'Endodoncia (tratamiento de conducto)', pieza: 'endodoncia' },
  extraccion_ind: { label: 'Extracción indicada', pieza: 'extraccion' },
  extraccion: { label: 'Extracción realizada', pieza: 'ausente' },
  corona: { label: 'Corona / prótesis fija', pieza: 'corona' },
  implante: { label: 'Implante', pieza: 'implante' },
  blanqueamiento: { label: 'Blanqueamiento' },
  ortodoncia: { label: 'Ortodoncia' },
  otro: { label: 'Otro' }
};

// Detección de la prestación a partir del texto que escribe la profesional
const PRESTACION_PALABRAS = [
  [/extracci[oó]n indicad|a extraer|indicar extracci/i, 'extraccion_ind'],
  [/extrac|exodoncia|sac[oó] (la )?pieza/i, 'extraccion'],
  [/endodon|conducto|tratamiento de conducto|\btc\b/i, 'endodoncia'],
  [/implant/i, 'implante'],
  [/corona|perno|pr[oó]tesis fija|funda/i, 'corona'],
  [/sellante|sellador/i, 'sellante'],
  [/obtura|resina|amalgama|composite|arreglo|restauraci/i, 'obturacion'],
  [/caries/i, 'caries'],
  [/limpieza|profilaxis|tartrectom|destartraje|sarro/i, 'limpieza'],
  [/blanque/i, 'blanqueamiento'],
  [/ortodon|brackets|alineador/i, 'ortodoncia'],
  [/consulta|control|revisi/i, 'consulta']
];

let estadoOdonto = 'caries';
let mostrarTemporales = false;

// ------------------------------------------
// Lectura / escritura de piezas
// ------------------------------------------

function leerPieza(valor) {
  if (!valor) return { estado: 'sano', caras: {} };
  if (typeof valor === 'string') {
    if (valor === 'caries') return { estado: 'sano', caras: { O: 'caries' } };
    if (valor === 'tratado') return { estado: 'sano', caras: { O: 'obturacion' } };
    return { estado: ESTADOS_PIEZA.includes(valor) ? valor : 'sano', caras: {} };
  }
  const caras = {};
  CARAS.forEach(c => {
    const v = valor.caras && valor.caras[c];
    // Sólo hallazgos de cara conocidos: un valor desconocido guardado en
    // la base no se dibuja (ni rompe el dibujo).
    if (v && ODONTO_HERRAMIENTAS[v] && ODONTO_HERRAMIENTAS[v].tipo === 'cara') caras[c] = v;
  });
  return { estado: ESTADOS_PIEZA.includes(valor.estado) ? valor.estado : 'sano', caras };
}

function escribirPieza(od, num, pieza) {
  const tieneCaras = Object.keys(pieza.caras).length > 0;
  if (pieza.estado === 'sano' && !tieneCaras) {
    delete od[num];
  } else {
    od[num] = { estado: pieza.estado, caras: Object.assign({}, pieza.caras) };
  }
}

function esSuperior(num) {
  const q = Math.floor(num / 10);
  return q === 1 || q === 2 || q === 5 || q === 6;
}

function esTemporal(num) {
  return num >= 51;
}

// Cuadrantes que se dibujan a la izquierda del gráfico (derecha del paciente)
function mesialALaDerecha(num) {
  const q = Math.floor(num / 10);
  return q === 1 || q === 4 || q === 5 || q === 8;
}

function tipoDiente(num) {
  const u = num % 10;
  if (esTemporal(num)) return u <= 2 ? 'incisivo' : u === 3 ? 'canino' : 'molar';
  if (u <= 2) return 'incisivo';
  if (u === 3) return 'canino';
  if (u <= 5) return 'premolar';
  return 'molar';
}

function nombrePieza(num) {
  const u = num % 10;
  const perm = ['', 'Incisivo central', 'Incisivo lateral', 'Canino', 'Primer premolar', 'Segundo premolar', 'Primer molar', 'Segundo molar', 'Tercer molar'];
  const temp = ['', 'Incisivo central temporal', 'Incisivo lateral temporal', 'Canino temporal', 'Primer molar temporal', 'Segundo molar temporal'];
  const q = Math.floor(num / 10);
  const zona = (q === 1 || q === 5) ? 'sup. der.' : (q === 2 || q === 6) ? 'sup. izq.' : (q === 3 || q === 7) ? 'inf. izq.' : 'inf. der.';
  return (esTemporal(num) ? temp[u] : perm[u]) + ' ' + zona;
}

function nombreCara(cara, num) {
  const anterior = ['incisivo', 'canino'].includes(tipoDiente(num));
  return {
    O: anterior ? 'Incisal' : 'Oclusal',
    V: 'Vestibular',
    L: esSuperior(num) ? 'Palatina' : 'Lingual',
    M: 'Mesial',
    D: 'Distal'
  }[cara];
}

function letraCara(cara, num) {
  if (cara === 'O') return ['incisivo', 'canino'].includes(tipoDiente(num)) ? 'I' : 'O';
  if (cara === 'L') return esSuperior(num) ? 'P' : 'L';
  return cara;
}

function resumenPieza(num, pieza) {
  const partes = [];
  if (pieza.estado !== 'sano') partes.push(ODONTO_HERRAMIENTAS[pieza.estado].label);
  const porTipo = {};
  CARAS.forEach(c => {
    const v = pieza.caras[c];
    if (v) (porTipo[v] = porTipo[v] || []).push(letraCara(c, num));
  });
  Object.keys(porTipo).forEach(t => partes.push(ODONTO_HERRAMIENTAS[t].label + ' ' + porTipo[t].join('')));
  return partes.length ? partes.join(' · ') : 'Sano';
}

// ------------------------------------------
// Dibujo SVG de cada pieza
// ------------------------------------------

// Silueta anatómica (raíz + corona) en una caja 40x50, corona abajo.
const SILUETAS = {
  incisivo: {
    raiz: 'M14.5 30 L17.5 7 Q20 3 22.5 7 L25.5 30 Z',
    corona: 'M14.5 30 Q20 31.5 25.5 30 Q27.5 39 26.5 47 Q20 48.5 13.5 47 Q12.5 39 14.5 30 Z',
    conductos: 'M20 7 L20 30'
  },
  canino: {
    raiz: 'M14.5 29 L18 4 Q20 1 22 4 L25.5 29 Z',
    corona: 'M14.5 29 Q20 30.5 25.5 29 Q28 37 26 42 L20 48.5 L14 42 Q12 37 14.5 29 Z',
    conductos: 'M20 4 L20 29'
  },
  premolar: {
    raiz: 'M13 29 L16.5 6 Q20 2 23.5 6 L27 29 Z',
    corona: 'M13 29 Q20 31 27 29 Q30 37 28.5 46 Q24.5 48 22 45.5 Q20 44 18 45.5 Q15.5 48 11.5 46 Q10 37 13 29 Z',
    conductos: 'M20 6 L20 29'
  },
  molar: {
    raiz: 'M8.5 29 L9.5 9 Q11.5 5 13.5 9 L16.5 24 Q20 20 23.5 24 L26.5 9 Q28.5 5 30.5 9 L31.5 29 Z',
    corona: 'M8.5 29 Q20 31.5 31.5 29 Q34.5 37 33 46 Q29 48.5 26 45.5 Q23 48 20 45.5 Q17 48 14 45.5 Q11 48.5 7 46 Q5.5 37 8.5 29 Z',
    conductos: 'M11.5 9 L13 28 M28.5 9 L27 28'
  }
};

function svgSilueta(num, pieza) {
  const s = SILUETAS[tipoDiente(num)];
  const est = pieza.estado;
  let g = '';
  if (est === 'implante') {
    g += '<path class="sil-raiz is-hidden" d="' + s.raiz + '"/>' +
      '<rect class="ov-azul-fill" x="16.5" y="6" width="7" height="23" rx="2"/>' +
      '<path class="ov-azul" d="M15 10h10M15 14.5h10M15 19h10M15 23.5h10"/>';
  } else {
    g += '<path class="sil-raiz" d="' + s.raiz + '"/>';
  }
  g += '<path class="sil-corona' + (est === 'corona' ? ' is-corona' : '') + '" d="' + s.corona + '"/>';
  g += '<path class="sil-cej" d="M' + (tipoDiente(num) === 'molar' ? '8.5' : '13.5') + ' 30 Q20 32 ' + (tipoDiente(num) === 'molar' ? '31.5' : '26.5') + ' 30"/>';
  if (est === 'endodoncia') g += '<path class="ov-azul ov-endo" d="' + s.conductos + '"/>';
  if (est === 'extraccion') g += '<path class="ov-rojo ov-x" d="M7 5 L33 47 M33 5 L7 47"/>';
  if (est === 'ausente') g += '<path class="ov-azul ov-x" d="M7 5 L33 47 M33 5 L7 47"/>';

  // Piezas inferiores: se espeja verticalmente (corona arriba, raíz abajo)
  const transform = esSuperior(num) ? '' : ' transform="matrix(1 0 0 -1 0 50)"';
  return '<svg class="pieza-sil" viewBox="0 0 40 50" aria-hidden="true" focusable="false"><g' + transform + '>' + g + '</g></svg>';
}

// Diagrama de 5 caras en caja 40x40. La posición de cada cara depende
// del cuadrante (vestibular hacia afuera, mesial hacia la línea media).
function svgCaras(num, pieza) {
  const sup = esSuperior(num);
  const mesDer = mesialALaDerecha(num);
  const zonas = {
    arriba: { pts: '2,2 38,2 27,13 13,13', cara: sup ? 'V' : 'L' },
    abajo: { pts: '2,38 38,38 27,27 13,27', cara: sup ? 'L' : 'V' },
    izq: { pts: '2,2 13,13 13,27 2,38', cara: mesDer ? 'D' : 'M' },
    der: { pts: '38,2 38,38 27,27 27,13', cara: mesDer ? 'M' : 'D' },
    centro: { pts: '13,13 27,13 27,27 13,27', cara: 'O' }
  };
  let g = '';
  Object.keys(zonas).forEach(k => {
    const z = zonas[k];
    const val = pieza.caras[z.cara];
    g += '<polygon class="cara' + (val ? ' f-' + val : '') + '" points="' + z.pts + '" data-cara="' + z.cara + '"><title>' +
      nombreCara(z.cara, num) + (val ? ': ' + ODONTO_HERRAMIENTAS[val].label : '') + '</title></polygon>';
  });
  if (pieza.estado === 'corona') g += '<circle class="ov-azul ov-corona" cx="20" cy="20" r="18.6"/>';
  if (pieza.estado === 'extraccion') g += '<path class="ov-rojo ov-x" d="M4 4 L36 36 M36 4 L4 36"/>';
  if (pieza.estado === 'ausente') g += '<path class="ov-azul ov-x" d="M4 4 L36 36 M36 4 L4 36"/>';
  return '<svg class="pieza-caras" viewBox="0 0 40 40" focusable="false">' + g + '</svg>';
}

function htmlPieza(num, od) {
  const pieza = leerPieza(od[num]);
  const sup = esSuperior(num);
  const resumen = resumenPieza(num, pieza);
  const tip = num + ' · ' + nombrePieza(num) + (resumen !== 'Sano' ? ' — ' + resumen : '');
  const numero = '<span class="pieza-num">' + num + '</span>';
  const cuerpo = sup ?
    numero + svgSilueta(num, pieza) + svgCaras(num, pieza) :
    svgCaras(num, pieza) + svgSilueta(num, pieza) + numero;
  const clases = 'pieza ' + (sup ? 'is-sup' : 'is-inf') + (esTemporal(num) ? ' is-temp' : '') +
    (pieza.estado !== 'sano' ? ' est-' + pieza.estado : '') + (resumen !== 'Sano' ? ' has-data' : '');
  return '<div class="' + clases + '" role="button" tabindex="0" data-tip="' + escapeHtml(tip) + '" aria-label="' + escapeHtml(tip) + '"' +
    ' onclick="odClick(event,' + num + ')" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();odClick(event,' + num + ')}">' +
    cuerpo + '</div>';
}

// ------------------------------------------
// Render
// ------------------------------------------

function setEstado(e) {
  if (!ODONTO_HERRAMIENTAS[e]) return;
  estadoOdonto = e;
  document.querySelectorAll('.odonto-opt').forEach(el => {
    el.classList.remove('active-opt');
    el.setAttribute('aria-pressed', 'false');
  });
  const opt = document.querySelector('.opt-' + e);
  if (opt) {
    opt.classList.add('active-opt');
    opt.setAttribute('aria-pressed', 'true');
  }
  const wrap = document.querySelector('#det-odonto .odonto-wrap');
  if (wrap) wrap.dataset.tool = ODONTO_HERRAMIENTAS[e].tipo;
}

function toggleTemporales(mostrar) {
  mostrarTemporales = !!mostrar;
  renderOdontograma();
}

function renderOdontograma() {
  const p = pacientes.find(x => x.id === detPacId);
  if (!p) return;
  const od = p.odontograma || {};

  // Si el paciente ya tiene registros en piezas temporales, se muestran
  const tieneTemporales = Object.keys(od).some(k => Number(k) >= 51);
  if (tieneTemporales) mostrarTemporales = true;
  const toggle = document.getElementById('odg-temp-toggle');
  if (toggle) toggle.checked = mostrarTemporales;
  const temp = document.getElementById('odg-temporales');
  if (temp) temp.hidden = !mostrarTemporales;

  renderFila('od-sup-der', DIENTES_SUP_DER, od);
  renderFila('od-sup-izq', DIENTES_SUP_IZQ, od);
  renderFila('od-inf-der', DIENTES_INF_DER, od);
  renderFila('od-inf-izq', DIENTES_INF_IZQ, od);
  if (mostrarTemporales) {
    renderFila('od-tsup-der', TEMP_SUP_DER, od);
    renderFila('od-tsup-izq', TEMP_SUP_IZQ, od);
    renderFila('od-tinf-der', TEMP_INF_DER, od);
    renderFila('od-tinf-izq', TEMP_INF_IZQ, od);
  }
  setEstado(estadoOdonto);
  renderHallazgos(p);
}

function renderFila(elementId, arrayDientes, od) {
  const fila = document.getElementById(elementId);
  if (!fila) return;
  fila.innerHTML = arrayDientes.map(num => htmlPieza(num, od)).join('');
}

function renderHallazgos(p) {
  const cont = document.getElementById('odg-hallazgos');
  if (!cont) return;
  const od = p.odontograma || {};
  const nums = Object.keys(od).map(Number).filter(n => PIEZAS_VALIDAS.includes(n)).sort((a, b) => a - b);
  const filas = nums.map(num => {
    const pieza = leerPieza(od[num]);
    const resumen = resumenPieza(num, pieza);
    if (resumen === 'Sano') return '';
    const rojo = pieza.estado === 'extraccion' || CARAS.some(c => pieza.caras[c] === 'caries');
    const azul = ['ausente', 'endodoncia', 'corona', 'implante'].includes(pieza.estado) || CARAS.some(c => ['obturacion', 'sellante'].includes(pieza.caras[c]));
    const ultimo = tratamientosVigentes(p).find(t => Array.isArray(t.piezas) && t.piezas.includes(num));
    return '<li class="hallazgo">' +
      '<span class="hallazgo-num num">' + num + '</span>' +
      '<div class="hallazgo-body"><strong>' + escapeHtml(nombrePieza(num)) + '</strong><span>' + escapeHtml(resumen) + '</span>' +
      (ultimo ? '<small>' + icon('clipboard') + 'Último tratamiento: ' + escapeHtml(ultimo.nombre) + ' · ' + fmtFecha(ultimo.fecha) + '</small>' : '') + '</div>' +
      '<span class="hallazgo-dots">' + (rojo ? '<i class="dot-rojo" title="A realizar"></i>' : '') + (azul ? '<i class="dot-azul" title="Realizado / existente"></i>' : '') + '</span>' +
      '</li>';
  }).filter(Boolean);

  cont.innerHTML = filas.length ?
    '<div class="sec" style="margin-top:20px">' + icon('clipboard') + 'Hallazgos registrados (' + filas.length + ')</div><ul class="hallazgos">' + filas.join('') + '</ul>' :
    '<div class="sec" style="margin-top:20px">Hallazgos registrados</div>' + emptyState('tooth', 'Sin hallazgos', 'Todas las piezas figuran sanas. Marcá caras o piezas con las herramientas de arriba.');
}

// ------------------------------------------
// Interacción
// ------------------------------------------

function odClick(event, num) {
  const face = event && event.target && event.target.closest ? event.target.closest('[data-cara]') : null;
  toggleDiente(num, face ? face.getAttribute('data-cara') : null);
}

async function toggleDiente(num, cara) {
  const p = pacientes.find(x => x.id === detPacId);
  if (!p) return;
  if (!p.odontograma) p.odontograma = {};

  const pieza = leerPieza(p.odontograma[num]);
  const herr = ODONTO_HERRAMIENTAS[estadoOdonto] || ODONTO_HERRAMIENTAS.caries;

  if (herr.tipo === 'borrar') {
    if (cara && pieza.caras[cara]) {
      delete pieza.caras[cara];
    } else {
      pieza.estado = 'sano';
      pieza.caras = {};
    }
  } else if (herr.tipo === 'cara') {
    const c = cara || 'O';
    if (pieza.caras[c] === estadoOdonto) delete pieza.caras[c];
    else pieza.caras[c] = estadoOdonto;
  } else {
    // Herramientas de pieza completa: el mismo estado otra vez lo quita
    pieza.estado = pieza.estado === estadoOdonto ? 'sano' : estadoOdonto;
    if (pieza.estado === 'ausente' || pieza.estado === 'implante') pieza.caras = {};
  }

  const antes = leerPieza(p.odontograma[num]);
  const sinCambios = JSON.stringify(antes) === JSON.stringify(pieza);
  if (sinCambios) return;

  // Historia clínica inalterable: primero se registra el asiento; si
  // falla, el odontograma no cambia.
  if (hcDisponible) {
    const asiento = await registrarAsiento(p, 'odontograma', {
      pieza: num,
      herramienta: estadoOdonto,
      antes,
      despues: { estado: pieza.estado, caras: Object.assign({}, pieza.caras) }
    }, hoyStr);
    if (!asiento) return;
  }

  escribirPieza(p.odontograma, num, pieza);
  if (!await save()) return;
  renderOdontograma();
}

// ------------------------------------------
// Vínculo con tratamientos
// ------------------------------------------

function detectarPrestacion(texto) {
  const t = String(texto || '');
  const hit = PRESTACION_PALABRAS.find(([re]) => re.test(t));
  return hit ? hit[1] : '';
}

// "16, 21 y 36" -> [16, 21, 36] (sólo piezas FDI válidas)
function parsePiezas(texto) {
  const nums = (String(texto || '').match(/\d{2}/g) || []).map(Number);
  return nums.filter((n, i) => PIEZAS_VALIDAS.includes(n) && nums.indexOf(n) === i);
}

function piezasInvalidas(texto) {
  return (String(texto || '').match(/\d+/g) || []).map(Number).filter(n => !PIEZAS_VALIDAS.includes(n));
}

function prestacionAfectaOdontograma(tipo) {
  const pr = PRESTACIONES[tipo];
  return !!(pr && (pr.cara || pr.pieza));
}

// Aplica una prestación al odontograma en memoria. Devuelve true si cambió algo.
function aplicarPrestacionEnOdontograma(p, tipo, piezas, caras) {
  const pr = PRESTACIONES[tipo];
  if (!pr || (!pr.cara && !pr.pieza) || !piezas.length) return false;
  if (!p.odontograma) p.odontograma = {};
  piezas.forEach(num => {
    const pieza = leerPieza(p.odontograma[num]);
    if (pr.cara) {
      (caras.length ? caras : ['O']).forEach(c => { pieza.caras[c] = pr.cara; });
      if (pieza.estado === 'ausente' || pieza.estado === 'extraccion') pieza.estado = 'sano';
    } else {
      pieza.estado = pr.pieza;
      if (pr.pieza === 'ausente' || pr.pieza === 'implante') pieza.caras = {};
      // Una endodoncia o corona resuelve la caries de la pieza: pasa a obturación
      if (pr.pieza === 'endodoncia' || pr.pieza === 'corona') {
        CARAS.forEach(c => { if (pieza.caras[c] === 'caries') pieza.caras[c] = 'obturacion'; });
      }
    }
    escribirPieza(p.odontograma, num, pieza);
  });
  return true;
}
