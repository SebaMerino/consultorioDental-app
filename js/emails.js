// ==========================================
// EMAILS: RECORDATORIOS DE TURNOS Y CAMPAÑAS PROMOCIONALES
// ------------------------------------------
// Versión asistida: la app arma cada email (destinatario, asunto y
// texto personalizado) y lo abre listo en Gmail; la profesional sólo
// aprieta Enviar. Las plantillas se guardan en config.plantillas para
// reutilizarlas cuando se active el envío automático (Supabase Edge
// Function + proveedor de email con dominio propio).
//
// Promociones: sólo a pacientes con aceptaPromos (Ley 25.326) y
// siempre con la indicación de cómo darse de baja.
// ==========================================

const PLANTILLAS_DEFAULT = {
  recordatorio: {
    asunto: 'Recordatorio de turno odontológico',
    cuerpo: 'Hola {nombre},\n\nTe recordamos tu turno con {profesional} el {fecha} a las {hora} hs.\n\nSi necesitás reprogramarlo, respondé este email o escribinos por WhatsApp.\n\n¡Te esperamos!'
  },
  promo: {
    asunto: '',
    cuerpo: 'Hola {nombre},\n\n\n\nSaludos,\n{profesional}'
  }
};

const PIE_BAJA = '\n\n—\nRecibís este email porque aceptaste recibir novedades de {profesional}. Si no querés recibir más, respondé este email con la palabra BAJA.';

function plantilla(tipo) {
  const guardada = (config.plantillas || {})[tipo] || {};
  return {
    asunto: guardada.asunto != null ? guardada.asunto : PLANTILLAS_DEFAULT[tipo].asunto,
    cuerpo: guardada.cuerpo != null ? guardada.cuerpo : PLANTILLAS_DEFAULT[tipo].cuerpo
  };
}

function completarPlantilla(texto, datos) {
  return String(texto || '').replace(/\{(nombre|profesional|fecha|hora)\}/g, (m, k) => datos[k] != null ? datos[k] : m);
}

function linkGmail(opciones) {
  const parametros = new URLSearchParams({ view: 'cm', fs: '1' });
  if (opciones.to) parametros.set('to', opciones.to);
  if (opciones.bcc) parametros.set('bcc', opciones.bcc);
  parametros.set('su', opciones.asunto || '');
  parametros.set('body', opciones.cuerpo || '');
  return 'https://mail.google.com/mail/?' + parametros.toString();
}

function primerNombre(nombre) {
  return String(nombre || '').trim().split(/\s+/)[0] || '';
}

function fechaLargaTurno(t) {
  return parseDate(t.fecha).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
}

function emailRecordatorio(t, paciente) {
  const pl = plantilla('recordatorio');
  const datos = {
    nombre: primerNombre(paciente.nombre),
    profesional: nombreProfesionalActual(),
    fecha: fechaLargaTurno(t),
    hora: t.hora
  };
  return {
    to: paciente.email,
    asunto: completarPlantilla(pl.asunto, datos),
    cuerpo: completarPlantilla(pl.cuerpo, datos)
  };
}

// ------------------------------------------
// Recordatorios de mañana (panel en Alertas)
// ------------------------------------------

function claveRecordatorio(t) {
  const user = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
  return 'consultorio-email-recordatorio-' + (user ? user.id : 'local') + '-' + t.id + '-' + t.fecha + '-' + t.hora;
}

function recordatorioEnviado(t) {
  try {
    return localStorage.getItem(claveRecordatorio(t)) === '1';
  } catch (e) {
    return false;
  }
}

function abrirRecordatorioEmail(turnoId) {
  const t = turnos.find(x => x.id === turnoId);
  const p = t && pacientes.find(x => x.id === t.pacId);
  if (!t || !p || !p.email) return;
  window.open(linkGmail(emailRecordatorio(t, p)), '_blank', 'noopener');
  try {
    localStorage.setItem(claveRecordatorio(t), '1');
  } catch (e) { /* sin almacenamiento local: sólo no se marca */ }
  renderRecordatoriosEmail();
}

function turnosDeManana() {
  return turnos
    .filter(t => diffD(t.fecha) === 1 && t.estado !== 'cancelado' && t.estado !== 'ausente')
    .sort((a, b) => a.hora.localeCompare(b.hora));
}

function renderRecordatoriosEmail() {
  const cont = document.getElementById('alerta-emails');
  if (!cont) return;
  const manana = turnosDeManana();
  const conEmail = manana.filter(t => {
    const p = pacientes.find(x => x.id === t.pacId);
    return p && p.email;
  });
  const sinEmail = manana.length - conEmail.length;
  const pendientes = conEmail.filter(t => !recordatorioEnviado(t)).length;

  const cabecera = '<div class="email-toolbar">' +
    '<span class="email-resumen">' + (manana.length ?
      '<strong>' + manana.length + '</strong> turno' + (manana.length > 1 ? 's' : '') + ' mañana · ' + pendientes + ' email' + (pendientes === 1 ? '' : 's') + ' por enviar' +
      (sinEmail ? ' · ' + sinEmail + ' sin email cargado' : '') : 'No hay turnos para mañana') + '</span>' +
    '<button type="button" class="btn" onclick="abrirCampanaEmail()">' + icon('mail') + 'Campaña / plantillas</button>' +
    '</div>';

  if (!conEmail.length) {
    cont.innerHTML = cabecera + (manana.length ?
      emptyState('mail', 'Ningún paciente de mañana tiene email', 'Cargá el email en la ficha del paciente para poder enviarle el recordatorio.') : '');
    return;
  }

  cont.innerHTML = cabecera + conEmail.map(t => {
    const p = pacientes.find(x => x.id === t.pacId);
    const enviado = recordatorioEnviado(t);
    return '<div class="card turno-card ' + (enviado ? 'is-confirmado' : 'is-pendiente') + '"><div class="alert-item">' +
      '<div class="avatar ' + avatarTone(p.nombre) + '" aria-hidden="true">' + escapeHtml(initials(p.nombre)) + '</div>' +
      '<div class="alert-item-body">' +
      '<div class="alert-item-title"><span class="num">' + escapeHtml(t.hora) + 'hs</span>' + escapeHtml(p.nombre) + '</div>' +
      '<div class="alert-item-meta">' + escapeHtml(p.email) + ' · ' + (enviado ? '<span class="badge b-ok">' + icon('check') + 'Email preparado</span>' : '<span class="badge b-neutral badge-dot">Sin enviar</span>') + '</div>' +
      '<div class="turno-actions"><button type="button" class="btn-email" onclick="abrirRecordatorioEmail(' + t.id + ')">' + icon('mail') + (enviado ? 'Abrir de nuevo' : 'Preparar email') + '</button></div>' +
      '</div></div></div>';
  }).join('');
}

// ------------------------------------------
// Campañas promocionales y plantillas (modal)
// ------------------------------------------

function destinatariosPromo() {
  return pacientes
    .filter(p => p.aceptaPromos && p.email && validarEmailOpcional(p.email))
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
}

function abrirCampanaEmail() {
  const promo = plantilla('promo');
  const rec = plantilla('recordatorio');
  document.getElementById('cp-asunto').value = promo.asunto;
  document.getElementById('cp-cuerpo').value = promo.cuerpo;
  document.getElementById('rp-asunto').value = rec.asunto;
  document.getElementById('rp-cuerpo').value = rec.cuerpo;
  document.getElementById('cp-aviso-migracion').hidden = extrasDisponibles;
  ['cp-asunto', 'cp-cuerpo'].forEach(id => document.getElementById(id).classList.remove('input-error'));
  renderDestinatariosCampana();
  abrirModal('campana');
}

function textoCampana(paciente) {
  const datos = { nombre: primerNombre(paciente ? paciente.nombre : ''), profesional: nombreProfesionalActual() };
  return {
    asunto: completarPlantilla(document.getElementById('cp-asunto').value.trim(), datos),
    cuerpo: completarPlantilla(document.getElementById('cp-cuerpo').value.trim() + PIE_BAJA, datos)
  };
}

function validarCampana() {
  if (!document.getElementById('cp-asunto').value.trim()) {
    mostrarError('Escribí el asunto de la campaña.');
    marcarCampoInvalido('cp-asunto');
    return false;
  }
  if (document.getElementById('cp-cuerpo').value.trim().length < 10) {
    mostrarError('Escribí el mensaje de la campaña.');
    marcarCampoInvalido('cp-cuerpo');
    return false;
  }
  return true;
}

function renderDestinatariosCampana() {
  const cont = document.getElementById('cp-destinatarios');
  if (!cont) return;
  const lista = destinatariosPromo();
  const sinConsentimiento = pacientes.filter(p => p.email && !p.aceptaPromos).length;
  document.getElementById('cp-resumen').textContent = lista.length ?
    lista.length + ' paciente' + (lista.length > 1 ? 's aceptaron' : ' aceptó') + ' recibir promociones' +
    (sinConsentimiento ? ' · ' + sinConsentimiento + ' con email no lo aceptaron (no se les envía)' : '') :
    'Ningún paciente aceptó recibir promociones todavía. Marcá la casilla en la ficha de cada paciente que lo autorice.';

  cont.innerHTML = lista.map(p =>
    '<li class="cp-dest"><span class="cp-dest-nombre">' + escapeHtml(p.nombre) + '</span><span class="cp-dest-email">' + escapeHtml(p.email) + '</span>' +
    '<button type="button" class="hc-anular adj-btn" onclick="abrirEmailCampana(' + p.id + ')">Preparar</button></li>').join('');
  document.getElementById('cp-acciones').hidden = !lista.length;
}

function abrirEmailCampana(pacienteId) {
  if (!validarCampana()) return;
  const p = pacientes.find(x => x.id === pacienteId);
  if (!p) return;
  const t = textoCampana(p);
  window.open(linkGmail({ to: p.email, asunto: t.asunto, cuerpo: t.cuerpo }), '_blank', 'noopener');
}

// Un solo email con todos en copia oculta (CCO): no personaliza el
// nombre, pero se envía de una vez. Si la lista es muy larga para el
// enlace, se copian los emails para pegarlos a mano.
async function abrirCampanaCCO() {
  if (!validarCampana()) return;
  const lista = destinatariosPromo();
  if (!lista.length) return;
  const datos = { nombre: '', profesional: nombreProfesionalActual() };
  const asunto = completarPlantilla(document.getElementById('cp-asunto').value.trim(), datos);
  const cuerpo = completarPlantilla(document.getElementById('cp-cuerpo').value.trim().replace(/Hola \{nombre\},?/i, 'Hola,') + PIE_BAJA, datos)
    .replace(/\{nombre\}/g, '');
  const bcc = lista.map(p => p.email).join(',');
  const url = linkGmail({ bcc, asunto, cuerpo });
  if (url.length > 7500) {
    await copiarEmailsCampana();
    window.open(linkGmail({ asunto, cuerpo }), '_blank', 'noopener');
    mostrarMensaje('La lista es larga: copiamos los emails. Pegalos en el campo CCO de Gmail.', 'success', 5000);
    return;
  }
  window.open(url, '_blank', 'noopener');
}

async function copiarEmailsCampana() {
  const emails = destinatariosPromo().map(p => p.email).join(', ');
  try {
    await navigator.clipboard.writeText(emails);
    mostrarMensaje('Emails copiados. Pegalos en el campo CCO para no mostrar las direcciones entre pacientes.', 'success', 4000);
  } catch (e) {
    prompt('Copiá estos emails:', emails);
  }
}

async function guardarPlantillasEmail() {
  config.plantillas = Object.assign({}, config.plantillas || {}, {
    recordatorio: {
      asunto: document.getElementById('rp-asunto').value.trim() || PLANTILLAS_DEFAULT.recordatorio.asunto,
      cuerpo: document.getElementById('rp-cuerpo').value.trim() || PLANTILLAS_DEFAULT.recordatorio.cuerpo
    },
    promo: {
      asunto: document.getElementById('cp-asunto').value.trim(),
      cuerpo: document.getElementById('cp-cuerpo').value.trim()
    }
  });
  if (!extrasDisponibles) {
    mostrarMensaje('Plantillas aplicadas en esta sesión. Para guardarlas, aplicá migracion_archivos_y_emails.sql.', 'success', 5000);
    renderRecordatoriosEmail();
    return;
  }
  if (!await save()) return;
  mostrarMensaje('Plantillas guardadas.', 'success');
  renderRecordatoriosEmail();
}
