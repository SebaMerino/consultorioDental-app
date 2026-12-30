// ==========================================
// GESTIÓN Y LISTADO DE PACIENTES
// ==========================================

function renderPacientes() {
    const q = document.getElementById('buscar').value.toLowerCase();
    const lista = pacientes.filter(p => !q || p.nombre.toLowerCase().includes(q) || p.tel.includes(q) || (p.email || '').toLowerCase().includes(q) || (p.dni || '').includes(q));
    
    document.getElementById('lista-pacientes').innerHTML = lista.length ? 
      lista.map(p => {
        const deuda = calcDeuda(p);
        const ul = turnos.filter(t => t.pacId === p.id && t.estado !== 'cancelado' && t.estado !== 'ausente').sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
        const ausTag = (p.ausencias || 0) >= 2 ? '<span class="ausencia-badge">' + icon('alert') + p.ausencias + ' ausencias</span>' : '';
        const turnoLabel = ul ? (ul.fecha >= hoyStr ? 'Próximo turno' : 'Último turno') : '';

        return '<div class="card patient-card" role="button" tabindex="0" aria-label="Abrir ficha de ' + escapeHtml(p.nombre) + '" onclick="abrirDetalle(' + p.id + ')" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();abrirDetalle(' + p.id + ')}">' +
          '<div class="patient-row">' +
            '<div class="avatar ' + avatarTone(p.nombre) + '" aria-hidden="true">' + escapeHtml(initials(p.nombre)) + '</div>' +
            '<div class="patient-info">' +
              '<div class="patient-name">' + escapeHtml(p.nombre) + '</div>' +
              '<div class="patient-meta">' +
                '<span>' + icon('phone') + '<span class="num">' + escapeHtml(p.tel) + '</span></span>' +
                (p.dni ? '<span>' + icon('idCard') + '<span class="num">' + escapeHtml(p.dni) + '</span></span>' : '') +
                (p.email ? '<span>' + icon('mail') + escapeHtml(p.email) + '</span>' : '') +
              '</div>' +
              '<div class="patient-tags">' +
                (p.obraSocial ? '<span class="badge b-info">' + icon('shield') + escapeHtml(p.obraSocial) + '</span>' : '') +
                ausTag +
              '</div>' +
            '</div>' +
            '<div class="patient-side">' +
              (deuda > 0 ? '<span class="badge b-red num">' + fmtMonto(deuda) + '</span>' : deuda < 0 ? '<span class="badge b-ok">A favor</span>' : '<span class="badge b-ok">' + icon('check') + 'Al día</span>') +
              '<small class="oculto-secretaria">' + tratamientosVigentes(p).length + ' trat.</small>' +
            '</div>' +
          '</div>' +
          '<div class="patient-foot">' + icon('calendar') + (ul ? turnoLabel + ': <strong>' + fmtFecha(ul.fecha) + '</strong>' : 'Sin turnos registrados') + '</div>' +
        '</div>';
      }).join('') :
      (pacientes.length ?
        emptyState('search', 'Sin resultados', 'No encontramos pacientes que coincidan con "' + q + '".') :
        emptyState('users', 'Todavía no hay pacientes', 'Cargá tu primer paciente con el botón "Nuevo paciente".'));
  }
  
  function calcDeuda(p) {
    return p.pagos.reduce((acc, pg) => acc + (pg.tipo === 'deuda' ? pg.monto : -pg.monto), 0);
  }

  function resetPacienteForm() {
    ['np-nombre', 'np-dni', 'np-tel', 'np-email', 'np-nac', 'np-os', 'np-obs'].forEach(id => {
      const campo = document.getElementById(id);
      if (campo) campo.value = '';
    });
    limpiarErroEnFormulario(['np-nombre', 'np-dni', 'np-tel', 'np-email', 'np-nac', 'np-os', 'np-obs']);
    const promos = document.getElementById('np-promos');
    if (promos) promos.checked = false;
    const promosWrap = document.getElementById('np-promos-wrap');
    if (promosWrap) promosWrap.hidden = !extrasDisponibles;

    const boton = document.getElementById('btn-guardar-paciente');
    if (boton) {
      boton.textContent = 'Guardar paciente';
      boton.disabled = false;
      boton.classList.remove('is-loading');
    }
  }
  
  async function guardarPaciente() {
    const nombre = normalizarTexto(document.getElementById('np-nombre').value);
    const dni = normalizarDni(document.getElementById('np-dni').value);
    const tel = normalizarTelefono(document.getElementById('np-tel').value);
    const email = normalizarEmail(document.getElementById('np-email').value);
    
    if (!nombre) {
      mostrarError('Ingresá el nombre del paciente.');
      marcarCampoInvalido('np-nombre');
      return;
    }

    if (dni && !validarDni(dni)) {
      mostrarError('Si ingresás un DNI, debe tener 7 u 8 dígitos.');
      marcarCampoInvalido('np-dni');
      return;
    }

    if (!validarTelefono(tel)) {
      mostrarError('Ingresá un teléfono válido para WhatsApp.');
      marcarCampoInvalido('np-tel');
      return;
    }

    if (!validarEmailOpcional(email)) {
      mostrarError('Ingresá un email válido o dejá el campo vacío.');
      marcarCampoInvalido('np-email');
      return;
    }

    if (!validarFechaNacimiento(document.getElementById('np-nac').value)) {
      mostrarError('La fecha de nacimiento no puede ser futura. Revisala o dejá el campo vacío.');
      marcarCampoInvalido('np-nac');
      return;
    }

    const pacienteDuplicado = pacientes.find(p => normalizarTelefono(p.tel) === tel);
    if (pacienteDuplicado) {
      mostrarError(`Ya existe ${pacienteDuplicado.nombre} con ese teléfono. Revisá el registro antes de crear otro.`);
      marcarCampoInvalido('np-tel');
      return;
    }
    
    setBtnLoading('btn-guardar-paciente');

    try {
      // El id lo asigna Supabase (columna identity): no se manda id acá.
      await AppState.agregarPaciente({
        nombre,
        dni,
        tel,
        email,
        nac: document.getElementById('np-nac').value,
        obraSocial: normalizarObraSocial(document.getElementById('np-os').value),
        obs: normalizarTexto(document.getElementById('np-obs').value),
        aceptaPromos: !!(document.getElementById('np-promos') || {}).checked,
        odontograma: {},
        ausencias: 0,
        tratamientos: [],
        pagos: []
      });

      AppState.refrescar();
      mostrarMensaje(`Paciente ${nombre} creado correctamente.`, 'success');
      cerrarModal('m-paciente');
    } catch (e) {
      mostrarError('No se pudo guardar el paciente. Revisá tu conexión e intentá de nuevo.');
    } finally {
      quitarBtnLoading('btn-guardar-paciente');
    }
  }