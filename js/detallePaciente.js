
// ==========================================
// FICHA CLÍNICA: DETALLE DEL PACIENTE
// ==========================================

function abrirDetalle(id) {
  detPacId = id;
  const p = pacientes.find(x => x.id === id);
  if (!p) return;

  document.getElementById('dp-nombre').textContent = p.nombre;
  document.getElementById('dp-tel').textContent = p.tel;
  const avatar = document.getElementById('dp-avatar');
  avatar.textContent = initials(p.nombre);
  avatar.className = 'avatar avatar-lg ' + avatarTone(p.nombre);

  const badgeWrap = document.getElementById('dp-ausencias-badge');
  badgeWrap.innerHTML = (p.ausencias || 0) >= 2 ?
    '<span class="ausencia-badge">' + icon('alert') + p.ausencias + ' ausencias</span>' : '';

  renderDpInfo(p);
  renderDatosPaciente(p);
  switchDetTab('datos');
  abrirModal('detalle');
}

function renderDpInfo(p) {
  const chips = [];
  if (p.obraSocial) chips.push('<span class="chip is-accent">' + icon('shield') + escapeHtml(p.obraSocial) + '</span>');
  if (p.dni) chips.push('<span class="chip">' + icon('idCard') + 'DNI <span class="num">' + escapeHtml(p.dni) + '</span></span>');
  if (p.nac) chips.push('<span class="chip">' + icon('cake') + fmtFecha(p.nac) + '</span>');
  if (p.email) chips.push('<span class="chip">' + icon('mail') + escapeHtml(p.email) + '</span>');

  let html = chips.length ? '<div class="patient-chips">' + chips.join('') + '</div>' : '';

  if (p.obs) {
    html += '<div class="alert-note" role="note">' + icon('alert') + '<span>' + escapeHtml(p.obs) + '</span></div>';
  } else if (p.tieneObservaciones) {
    // Perfil secretaria: sabe que hay indicaciones, pero no el detalle.
    html += '<div class="alert-note" role="note">' + icon('alert') + '<span>Tiene observaciones clínicas (alergias, medicación…). Consultalas con el profesional.</span></div>';
  }

  document.getElementById('dp-obs-wrap').innerHTML = html;
}

function renderDatosPaciente(p) {
  const wrap = document.getElementById('det-datos');
  if (!wrap) return;

  wrap.innerHTML = '' +
    '<div class="card" style="margin-bottom:10px;box-shadow:none">' +
      '<div class="sec" style="margin:0 0 14px">Datos personales</div>' +
      '<div class="detail-field-grid">' +
        '<div class="fg" style="margin:0"><label for="edit-nombre">Nombre</label><input id="edit-nombre" class="form-input" value="' + escapeHtml(p.nombre) + '" /></div>' +
        '<div class="fg" style="margin:0"><label for="edit-dni">DNI</label><input id="edit-dni" class="form-input" type="text" inputmode="numeric" maxlength="8" value="' + escapeHtml(p.dni || '') + '" /></div>' +
        '<div class="fg" style="margin:0"><label for="edit-tel">Teléfono</label><input id="edit-tel" class="form-input" type="tel" inputmode="numeric" maxlength="10" pattern="[0-9]{10}" value="' + escapeHtml(p.tel) + '" /></div>' +
        '<div class="fg" style="margin:0"><label for="edit-email">Email para recordatorios</label><input id="edit-email" class="form-input" type="email" autocomplete="email" value="' + escapeHtml(p.email || '') + '" /></div>' +
        '<div class="fg" style="margin:0"><label for="edit-nac">Fecha de nacimiento</label><input id="edit-nac" class="form-input" type="date" min="1900-01-01" value="' + escapeHtml(p.nac || '') + '" /></div>' +
        '<div class="fg" style="margin:0"><label for="edit-os">Obra social</label><input id="edit-os" class="form-input" list="lista-obras-sociales" autocomplete="off" value="' + escapeHtml(p.obraSocial || '') + '" /></div>' +
        '<div class="fg oculto-secretaria" style="margin:0"><label for="edit-obs">Observaciones</label><textarea id="edit-obs" class="form-input" style="min-height:70px">' + escapeHtml(p.obs || '') + '</textarea></div>' +
      '</div>' +
      (extrasDisponibles ? '<label class="check-consent"><input id="edit-promos" type="checkbox"' + (p.aceptaPromos ? ' checked' : '') + '><span>Acepta recibir novedades y promociones del consultorio por email</span></label>' : '') +
      '<div class="detail-actions">' +
        '<button class="btn btn-green" style="flex:1;min-height:42px" onclick="guardarDatosPaciente()">' + icon('check') + 'Guardar cambios</button>' +
        '<button class="btn btn-del oculto-secretaria" style="flex:1;min-height:42px" onclick="eliminarPaciente(' + p.id + ')">' + icon('trash') + 'Eliminar</button>' +
      '</div>' +
    '</div>';
  document.getElementById('edit-nac').max = fechaStr(new Date());
}

async function guardarDatosPaciente() {
  const p = pacientes.find(x => x.id === detPacId);
  if (!p) return;

  const nombre = normalizarTexto(document.getElementById('edit-nombre').value);
  const dni = normalizarDni(document.getElementById('edit-dni').value);
  const tel = normalizarTelefono(document.getElementById('edit-tel').value);
  const email = normalizarEmail(document.getElementById('edit-email').value);

  if (!nombre) {
    alert('Ingresá un nombre para el paciente');
    return;
  }
  if (dni && !validarDni(dni)) {
    alert('Si ingresás un DNI, debe tener 7 u 8 dígitos');
    return;
  }
  if (!validarTelefono(tel)) {
    alert('Ingresá un teléfono válido');
    return;
  }
  if (!validarEmailOpcional(email)) {
    mostrarError('Ingresá un email válido o dejá el campo vacío.');
    marcarCampoInvalido('edit-email');
    return;
  }
  if (!validarFechaNacimiento(document.getElementById('edit-nac').value)) {
    mostrarError('La fecha de nacimiento no puede ser futura. Revisala o dejá el campo vacío.');
    marcarCampoInvalido('edit-nac');
    return;
  }

  const duplicate = pacientes.find(x => x.id !== p.id && normalizarTelefono(x.tel) === tel);
  if (duplicate) {
    alert('Ya existe otro paciente con ese teléfono');
    return;
  }

  p.nombre = nombre;
  p.dni = dni;
  p.tel = tel;
  p.email = email;
  p.nac = document.getElementById('edit-nac').value;
  p.obraSocial = normalizarObraSocial(document.getElementById('edit-os').value);
  p.obs = normalizarTexto(document.getElementById('edit-obs').value);
  const promos = document.getElementById('edit-promos');
  if (promos) p.aceptaPromos = promos.checked;

  if (!await save()) return;
  renderPacientes();
  renderAll();
  cerrarModal('m-detalle');
  mostrarMensaje('Datos del paciente actualizados', 'success');
}

async function eliminarPaciente(id) {
  const p = pacientes.find(x => x.id === id);
  if (!p) return;

  const aviso = hcDisponible && asientosDePaciente(id).length ?
    '\n\nSu historia clínica (' + asientosDePaciente(id).length + ' asientos) se conserva igual, como exige la ley.' : '';
  if (!confirm('¿Seguro que querés eliminar a ' + p.nombre + '?' + aviso)) return;

  try {
    await AppState.eliminarPaciente(id);
  } catch (e) {
    mostrarError('No se pudo eliminar el paciente. Revisá tu conexión e intentá de nuevo.');
    return;
  }
  renderPacientes();
  renderAll();
  cerrarModal('m-detalle');
  mostrarMensaje('Paciente eliminado', 'success');
}

function switchDetTab(tab) {
  document.querySelectorAll('.modal-tab').forEach(el => el.classList.remove('active'));
  const activeBtn = document.querySelector('[onclick="switchDetTab(\'' + tab + '\')"]');
  if (activeBtn) activeBtn.classList.add('active');

  ['det-datos', 'det-odonto', 'det-trats', 'det-archivos', 'det-pagos', 'det-turnos', 'det-historial'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  });

  if (tab === 'datos') {
    document.getElementById('det-datos').style.display = 'block';
    const p = pacientes.find(x => x.id === detPacId);
    if (p) renderDatosPaciente(p);
  } else if (tab === 'odonto') {
    document.getElementById('det-odonto').style.display = 'block';
    renderOdontograma();
  } else if (tab === 'trats') {
    document.getElementById('det-trats').style.display = 'block';
    renderDetTrats();
  } else if (tab === 'archivos') {
    document.getElementById('det-archivos').style.display = 'block';
    renderArchivos();
  } else if (tab === 'pagos') {
    document.getElementById('det-pagos').style.display = 'block';
    renderDetPagos();
  } else if (tab === 'turnos') {
    document.getElementById('det-turnos').style.display = 'block';
    renderDetTurnos();
  } else if (tab === 'historial') {
    document.getElementById('det-historial').style.display = 'block';
    renderHistorialPaciente(detPacId);
  }
}

function renderDetTrats() {
  const p = pacientes.find(x => x.id === detPacId);
  if (!p) return;

  llenarTiposTrat();

  document.getElementById('dp-trats').innerHTML = p.tratamientos.length ?
    p.tratamientos.map(t => {
      let piezas = '';
      if (Array.isArray(t.piezas) && t.piezas.length) {
        const caras = Array.isArray(t.caras) && t.caras.length ? ' · ' + t.caras.join('') : '';
        piezas = '<div class="trat-piezas">' + icon('tooth') + '<span class="num">Pieza' + (t.piezas.length > 1 ? 's ' : ' ') + escapeHtml(t.piezas.join(', ')) + '</span>' + escapeHtml(caras) + '</div>';
      }
      let meta = '';
      if (t.hcId) {
        meta = '<div class="trat-meta">' + icon('shield') + '<span>Asiento <span class="num">#' + t.hcId + '</span> · ' +
          escapeHtml(fmtFechaHora(t.registrado)) + (t.autor ? ' · ' + escapeHtml(t.autor) : '') + '</span>' +
          (!t.anulado ? '<button type="button" class="hc-anular" onclick="anularAsientoHC(' + t.hcId + ')">Anular</button>' : '') + '</div>';
      } else if (hcDisponible) {
        meta = '<div class="trat-meta is-legacy">Registro anterior a la historia clínica inalterable</div>';
      }
      const anulado = t.anulado ?
        '<div class="hc-anulado-motivo">Anulado el ' + escapeHtml(fmtFechaHora(t.anulado.registrado)) + ': ' + escapeHtml(t.anulado.motivo) + '</div>' : '';
      return '<div class="trat-item' + (t.anulado ? ' is-anulado' : '') + '"><div class="trat-fecha">' + fmtFecha(t.fecha) + '</div><div class="trat-nombre">' + escapeHtml(t.nombre) +
        (t.anulado ? ' <span class="badge b-red">Anulado</span>' : '') + '</div>' + piezas +
        (t.nota ? '<div class="trat-nota">' + escapeHtml(t.nota) + '</div>' : '') + anulado + meta + '</div>';
    }).join('') :
    emptyState('clipboard', 'Sin tratamientos registrados', 'Registrá el primero con el formulario de abajo.');
}

// ------------------------------------------
// Formulario de tratamiento vinculado al odontograma
// ------------------------------------------

function llenarTiposTrat() {
  const sel = document.getElementById('nt-tipo');
  if (!sel || sel.options.length) return;
  sel.innerHTML = Object.keys(PRESTACIONES).map(k =>
    '<option value="' + k + '">' + escapeHtml(PRESTACIONES[k].label) + '</option>').join('');
}

let tipoTratManual = false;

function onTipoTratChange() {
  tipoTratManual = true;
  actualizarFormOdonto();
}

// Si la profesional escribe "Extracción 48", se sugiere el tipo y la pieza
function detectarTipoTrat() {
  const nombre = document.getElementById('nt-nombre').value;
  const sel = document.getElementById('nt-tipo');
  if (!tipoTratManual) {
    sel.value = detectarPrestacion(nombre);
  }
  const piezasInput = document.getElementById('nt-piezas');
  if (piezasInput && !piezasInput.dataset.manual) {
    const detectadas = parsePiezas(nombre);
    piezasInput.value = detectadas.join(', ');
  }
  actualizarFormOdonto();
}

function toggleCaraTrat(btn) {
  const on = btn.getAttribute('aria-pressed') !== 'true';
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  btn.classList.toggle('is-on', on);
}

function carasTratSeleccionadas() {
  return Array.from(document.querySelectorAll('#nt-caras [data-cara][aria-pressed="true"]')).map(b => b.dataset.cara);
}

function actualizarFormOdonto() {
  const tipo = document.getElementById('nt-tipo').value;
  const wrap = document.getElementById('nt-odonto');
  const pr = PRESTACIONES[tipo];
  const afecta = prestacionAfectaOdontograma(tipo);
  wrap.hidden = !afecta;
  document.getElementById('nt-caras-wrap').hidden = !(pr && pr.cara);
  const hint = document.getElementById('nt-odonto-hint');
  if (afecta) {
    const efecto = pr.cara ? 'marca ' + ODONTO_HERRAMIENTAS[pr.cara].label.toLowerCase() + ' en las caras elegidas (oclusal si no elegís ninguna)' :
      'marca la pieza como ' + ODONTO_HERRAMIENTAS[pr.pieza].label.toLowerCase();
    hint.innerHTML = icon('tooth') + 'Se actualiza el odontograma: ' + escapeHtml(efecto) + '.';
  } else {
    hint.textContent = '';
  }
}

function resetFormTrat() {
  ['nt-nombre', 'nt-fecha', 'nt-nota', 'nt-piezas'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const piezasInput = document.getElementById('nt-piezas');
  if (piezasInput) delete piezasInput.dataset.manual;
  const sel = document.getElementById('nt-tipo');
  if (sel) sel.value = '';
  tipoTratManual = false;
  document.querySelectorAll('#nt-caras [data-cara]').forEach(b => {
    b.setAttribute('aria-pressed', 'false');
    b.classList.remove('is-on');
  });
  actualizarFormOdonto();
}

function renderDetPagos() {
  const p = pacientes.find(x => x.id === detPacId);
  if (!p) return;

  const deuda = calcDeuda(p);
  const dBox = document.getElementById('dp-deuda');

  if (deuda > 0) {
    dBox.style.background = 'var(--red-light)';
    dBox.innerHTML = '<span style="color:var(--red);font-size:14px;font-weight:700">Saldo pendiente</span><span class="badge b-red" style="font-size:14px">' + fmtMonto(deuda) + '</span>';
  } else if (deuda < 0) {
    dBox.style.background = 'var(--green-light)';
    dBox.innerHTML = '<span style="color:var(--green-dark);font-size:14px;font-weight:700">Saldo a favor</span><span class="badge b-ok" style="font-size:14px">' + fmtMonto(Math.abs(deuda)) + '</span>';
  } else {
    dBox.style.background = 'var(--bg-sunken)';
    dBox.innerHTML = '<span style="color:var(--text2);font-size:14px;font-weight:600">Cuenta al día</span><span class="badge b-ok" style="font-size:14px">$0</span>';
  }

  document.getElementById('dp-pagos').innerHTML = p.pagos.length ?
    p.pagos.map(pg => {
      const signo = pg.tipo === 'deuda' ? '+' : '—';
      const col = pg.tipo === 'deuda' ? 'var(--red)' : 'var(--green-dark)';
      const met = pg.metodo ? ' · <span style="text-transform:capitalize;color:var(--text3)">' + escapeHtml(pg.metodo.replace('_', ' ')) + '</span>' : '';

      return '<div class="pago-row"><div><div style="font-size:13px;font-weight:500">' + escapeHtml(pg.desc) + '</div><div style="font-size:11px;color:var(--text2)">' + fmtFecha(pg.fecha) + met + '</div></div><div style="font-size:14px;font-weight:600;color:' + col + '">' + signo + fmtMonto(pg.monto) + '</div></div>';
    }).join('') :
    emptyState('wallet', 'Sin movimientos de caja', 'Los cobros y deudas que registres aparecerán acá.');
}

function renderDetTurnos() {
  const pt = turnos.filter(t => t.pacId === detPacId).sort((a, b) => b.fecha.localeCompare(a.fecha) || b.hora.localeCompare(a.hora));

  document.getElementById('dp-turnos-pac').innerHTML = pt.length ?
    pt.map(t => cardTurno(t, t.fecha === hoyStr)).join('') :
    emptyState('calendar', 'Sin historial de turnos', 'Este paciente todavía no tiene turnos agendados.');
}

async function agregarTrat() {
  const p = pacientes.find(x => x.id === detPacId);
  const nombre = document.getElementById('nt-nombre').value.trim();
  const fecha = document.getElementById('nt-fecha').value || hoyStr;
  const nota = document.getElementById('nt-nota').value.trim();
  const tipo = document.getElementById('nt-tipo').value;
  const textoPiezas = document.getElementById('nt-piezas').value;
  const piezas = prestacionAfectaOdontograma(tipo) ? parsePiezas(textoPiezas) : [];
  const caras = PRESTACIONES[tipo] && PRESTACIONES[tipo].cara ? carasTratSeleccionadas() : [];

  if (!nombre && !tipo) {
    alert('Ingresá el nombre del tratamiento');
    return;
  }
  if (prestacionAfectaOdontograma(tipo)) {
    const malas = piezasInvalidas(textoPiezas);
    if (malas.length) {
      alert('Pieza no válida en notación FDI: ' + malas.join(', ') + '. Usá números como 11–48 (o 51–85 en temporales).');
      return;
    }
    if (!piezas.length && !confirm('No indicaste ninguna pieza: el tratamiento se guarda pero el odontograma no cambia. ¿Continuar?')) {
      return;
    }
  }

  const trat = {
    fecha,
    nombre: nombre || PRESTACIONES[tipo].label,
    nota
  };
  if (tipo) trat.tipo = tipo;
  if (piezas.length) trat.piezas = piezas;
  if (caras.length) trat.caras = caras;

  if (hcDisponible) {
    // Historia clínica inalterable: el tratamiento queda como asiento
    // con hora, autor y código de integridad. Si falla, no se toca nada.
    const contenido = { nombre: trat.nombre, nota: trat.nota };
    if (trat.tipo) contenido.tipo = trat.tipo;
    if (trat.piezas) contenido.piezas = trat.piezas;
    if (trat.caras) contenido.caras = trat.caras;
    const asiento = await registrarAsiento(p, 'tratamiento', contenido, fecha);
    if (!asiento) return;
  } else {
    p.tratamientos.unshift(trat);
  }

  const cambioOdonto = aplicarPrestacionEnOdontograma(p, tipo, piezas, caras);

  resetFormTrat();

  if (!await save()) return;
  renderDetTrats();
  if (cambioOdonto) renderOdontograma();
  renderPacientes();
  renderDashboard();
  if (cambioOdonto) {
    mostrarMensaje('Odontograma actualizado: pieza' + (piezas.length > 1 ? 's ' : ' ') + piezas.join(', '));
  }
}

async function agregarPago() {
  const p = pacientes.find(x => x.id === detPacId);
  const desc = document.getElementById('np-desc').value.trim();
  const monto = parseMonto(document.getElementById('np-monto').value);
  const tipo = document.getElementById('np-tipo').value;
  const metodo = document.getElementById('np-metodo').value;

  if (!desc || isNaN(monto) || monto <= 0) {
    alert('Completá la descripción y un monto válido');
    return;
  }

  p.pagos.unshift({
    fecha: hoyStr,
    desc,
    monto,
    tipo,
    metodo
  });

  document.getElementById('np-desc').value = '';
  document.getElementById('np-monto').value = '';

  if (!await save()) return;
  renderDetPagos();
  renderPacientes();
  renderDashboard();
}