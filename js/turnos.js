// ==========================================
// GESTIÓN DEL MODAL NUEVO TURNO
// ==========================================

function actualizarSelectPac() {
    const sel = document.getElementById('f-pac');
    sel.innerHTML = '<option value="">— Seleccionar —</option><option value="nuevo">+ Nuevo paciente</option>' + 
      pacientes.map(p => '<option value="' + p.id + '">' + escapeHtml(p.nombre) + '</option>').join('');
  }
  
  function autoTel() {
    const pid = parseInt(document.getElementById('f-pac').value);
    const p = pacientes.find(x => x.id === pid);
    if (p) document.getElementById('f-tel').value = p.tel;
  }
  
  function onPacChange() {
    const v = document.getElementById('f-pac').value;
    if (v === 'nuevo') {
      document.getElementById('turno-pac-existente').style.display = 'none';
      document.getElementById('turno-pac-nuevo').style.display = 'block';
      document.getElementById('f-tel').value = '';
      document.getElementById('tn-nombre').value = '';
      document.getElementById('tn-dni').value = '';
      document.getElementById('tn-tel').value = '';
      document.getElementById('tn-email').value = '';
      document.getElementById('tn-nac').value = '';
      document.getElementById('tn-os').value = '';
      document.getElementById('tn-obs').value = '';
      limpiarErroEnFormulario(['tn-nombre', 'tn-dni', 'tn-tel', 'tn-email', 'tn-nac', 'tn-os', 'tn-obs']);
    } else {
      document.getElementById('turno-pac-existente').style.display = 'block';
      document.getElementById('turno-pac-nuevo').style.display = 'none';
      document.getElementById('tn-nombre').value = '';
      document.getElementById('tn-dni').value = '';
      document.getElementById('tn-tel').value = '';
      document.getElementById('tn-email').value = '';
      document.getElementById('tn-nac').value = '';
      document.getElementById('tn-os').value = '';
      document.getElementById('tn-obs').value = '';
      autoTel();
      limpiarErroEnFormulario(['tn-nombre', 'tn-dni', 'tn-tel', 'tn-email', 'tn-nac', 'tn-os', 'tn-obs']);
    }
  }
  
  let turnoEditId = null;

  function resetTurnoForm() {
    turnoEditId = null;
    const pacSelect = document.getElementById('f-pac');
    if (pacSelect) {
      pacSelect.innerHTML = '<option value="">— Seleccionar —</option><option value="nuevo">+ Nuevo paciente</option>' +
        pacientes.map(p => '<option value="' + p.id + '">' + escapeHtml(p.nombre) + '</option>').join('');
      pacSelect.value = '';
    }
    document.getElementById('f-tel').value = '';
    document.getElementById('f-motivo').value = '';
    document.getElementById('f-recurrente').value = '';
    document.getElementById('f-duracion').value = '30';
    document.getElementById('fg-duracion').hidden = !duracionDisponible;
    if (typeof prepararProfesionalTurno === 'function') prepararProfesionalTurno(profesionalPorDefecto());
    document.getElementById('tn-nombre').value = '';
    document.getElementById('tn-dni').value = '';
    document.getElementById('tn-tel').value = '';
    document.getElementById('tn-email').value = '';
    document.getElementById('tn-nac').value = '';
    document.getElementById('tn-os').value = '';
    document.getElementById('tn-obs').value = '';
    document.getElementById('turno-pac-existente').style.display = 'block';
    document.getElementById('turno-pac-nuevo').style.display = 'none';
    limpiarErroEnFormulario(['f-pac', 'f-tel', 'f-fecha', 'f-hora', 'f-motivo', 'tn-nombre', 'tn-dni', 'tn-tel', 'tn-email', 'tn-nac', 'tn-os', 'tn-obs']);
    const btn = document.getElementById('btn-guardar-turno');
    if (btn) btn.textContent = 'Guardar turno';
    
    const fi = document.getElementById('f-fecha');
    fi.value = hoyStr;
    fi.min = hoyStr;
  }

  function reprogramarTurno(id) {
    const t = turnos.find(x => x.id === id);
    if (!t) return;

    turnoEditId = id;
    actualizarSelectPac();
    document.getElementById('f-pac').value = String(t.pacId);
    document.getElementById('f-tel').value = t.tel || '';
    document.getElementById('f-fecha').value = t.fecha;
    document.getElementById('f-hora').value = t.hora;
    document.getElementById('f-motivo').value = t.motivo || '';
    document.getElementById('f-recurrente').value = t.recurrente || '';
    asignarDuracionForm(duracionTurno(t));
    document.getElementById('fg-duracion').hidden = !duracionDisponible;
    if (typeof prepararProfesionalTurno === 'function') prepararProfesionalTurno(t.profesionalId);
    document.getElementById('turno-pac-nuevo').style.display = 'none';
    document.getElementById('turno-pac-existente').style.display = 'block';
    document.getElementById('btn-guardar-turno').textContent = 'Guardar cambios';
    abrirModal('turno');
  }
  
  // Si el turno tiene una duración que no está en la lista, la agrega.
  function asignarDuracionForm(min) {
    const sel = document.getElementById('f-duracion');
    if (![...sel.options].some(o => o.value === String(min))) {
      sel.add(new Option(min + ' min', String(min)));
    }
    sel.value = String(min);
  }

  async function guardarTurno() {
    const pv = document.getElementById('f-pac').value;
    const fecha = document.getElementById('f-fecha').value;
    const hora = document.getElementById('f-hora').value;
    const motivo = normalizarTexto(document.getElementById('f-motivo').value);
    const recurrente = document.getElementById('f-recurrente').value;
    const duracion = parseInt(document.getElementById('f-duracion').value, 10) || 30;
    const modoEdicion = !!turnoEditId;
    // undefined = la clínica no usa agenda por odontóloga (no se toca el dato).
    const profesionalId = typeof profesionalElegidoTurno === 'function' ? profesionalElegidoTurno() : undefined;
    const laborable = typeof esLaborablePara === 'function' ? esLaborablePara(fecha, profesionalId) : esHabilidado(fecha);
    
    if (!pv) {
      mostrarError('Seleccioná un paciente o creá uno nuevo para seguir.');
      marcarCampoInvalido('f-pac');
      return;
    }
    
    if (!fecha) {
      mostrarError('Completá la fecha del turno.');
      marcarCampoInvalido('f-fecha');
      return;
    }

    if (!hora) {
      mostrarError('Completá la hora del turno.');
      marcarCampoInvalido('f-hora');
      return;
    }

    if (fecha < hoyStr) {
      mostrarError('La fecha del turno debe ser hoy o una fecha futura.');
      marcarCampoInvalido('f-fecha');
      return;
    }

    // Trae los turnos de ese día que pudo haber dado otra persona.
    if (typeof refrescarTurnosDelDia === 'function') await refrescarTurnosDelDia(fecha);
    const turnosQueChocanAhora = typeof turnosQueChocanCon === 'function' ? turnosQueChocanCon(turnos, profesionalId) : turnos;
    const turnoEnHorario = buscarTurnoEnHorario(turnosQueChocanAhora, fecha, hora, turnoEditId);
    if (turnoEnHorario) {
      const pacienteEnHorario = pacientes.find(p => p.id === turnoEnHorario.pacId);
      mostrarError('Ese horario ya está ocupado' + (pacienteEnHorario ? ' por ' + pacienteEnHorario.nombre : '') + '. Elegí otro horario.');
      return;
    }

    const superpuesto = buscarTurnoSuperpuesto(turnosQueChocanAhora, fecha, hora, duracion, turnoEditId);
    if (superpuesto && !confirm('Este turno se superpone con el de ' + textoSuperposicion(superpuesto) + '. ¿Agendarlo igual?')) {
      return;
    }

    if (!laborable && !confirm((profesionalId ? nombreProfesional(profesionalId) + ' no atiende ese día o lo tiene bloqueado' : 'Este día no es laborable o está bloqueado') + '. ¿Agendarlo igual?')) {
      return;
    }

    let pid, tel, nombrePaciente;
    
    if (pv === 'nuevo') {
      const nombre = normalizarTexto(document.getElementById('tn-nombre').value);
      const dni = normalizarDni(document.getElementById('tn-dni').value);
      const telInput = normalizarTelefono(document.getElementById('tn-tel').value);
      const email = normalizarEmail(document.getElementById('tn-email').value);
      
      if (!nombre) {
        mostrarError('Ingresá el nombre del paciente nuevo.');
        marcarCampoInvalido('tn-nombre');
        return;
      }

      if (dni && !validarDni(dni)) {
        mostrarError('Si ingresás un DNI, debe tener 7 u 8 dígitos.');
        marcarCampoInvalido('tn-dni');
        return;
      }

      if (!validarTelefono(telInput)) {
        mostrarError('Ingresá un teléfono válido para WhatsApp.');
        marcarCampoInvalido('tn-tel');
        return;
      }

      if (!validarEmailOpcional(email)) {
        mostrarError('Ingresá un email válido o dejá el campo vacío.');
        marcarCampoInvalido('tn-email');
        return;
      }

      if (!validarFechaNacimiento(document.getElementById('tn-nac').value)) {
        mostrarError('La fecha de nacimiento no puede ser futura. Revisala o dejá el campo vacío.');
        marcarCampoInvalido('tn-nac');
        return;
      }

      const pacienteExistente = AppState.getPacienteByTel(telInput);
      if (pacienteExistente) {
        mostrarError(`Ya existe el paciente ${pacienteExistente.nombre}. Se usará ese registro.`);
        pid = pacienteExistente.id;
        tel = normalizarTelefono(pacienteExistente.tel);
        nombrePaciente = pacienteExistente.nombre;
      } else {
        try {
          const nuevo = await AppState.agregarPaciente({
            nombre,
            dni,
            tel: telInput,
            email,
            nac: document.getElementById('tn-nac').value,
            obraSocial: normalizarObraSocial(document.getElementById('tn-os').value),
            obs: normalizarTexto(document.getElementById('tn-obs').value),
            odontograma: {},
            ausencias: 0,
            tratamientos: [],
            pagos: []
          });
          pid = nuevo.id;
          tel = telInput;
          nombrePaciente = nombre;
        } catch (e) {
          mostrarError('No se pudo crear el paciente. Revisá tu conexión e intentá de nuevo.');
          return;
        }
      }
    } else {
      pid = parseInt(pv, 10);
      const pacienteSeleccionado = pacientes.find(x => x.id === pid);
      tel = normalizarTelefono(document.getElementById('f-tel').value || (pacienteSeleccionado ? pacienteSeleccionado.tel : ''));
      nombrePaciente = pacienteSeleccionado ? pacienteSeleccionado.nombre : 'Paciente';

      if (!validarTelefono(tel)) {
        mostrarError('El paciente seleccionado necesita un teléfono válido.');
        marcarCampoInvalido('f-tel');
        return;
      }
    }

    setBtnLoading('btn-guardar-turno');

    try {
      if (modoEdicion) {
        const turnoActual = turnos.find(t => t.id === turnoEditId);
        if (!turnoActual) {
          mostrarError('No se encontró el turno a actualizar.');
          return;
        }
        turnoActual.pacId = pid;
        turnoActual.tel = tel;
        turnoActual.fecha = fecha;
        turnoActual.hora = hora;
        turnoActual.motivo = motivo;
        turnoActual.recurrente = recurrente || null;
        turnoActual.duracion = duracion;
        if (profesionalId !== undefined) turnoActual.profesionalId = profesionalId;
        if (!await save()) return;
        mostrarMensaje(`Turno actualizado para ${nombrePaciente}.`, 'success');
      } else {
        await AppState.agregarTurno({
          pacId: pid,
          tel,
          fecha,
          hora,
          motivo,
          confirmado: false,
          estado: 'activo',
          recurrente: recurrente || null,
          duracion,
          profesionalId: profesionalId || null
        });

        if (recurrente) {
          const d = parseDate(fecha);
          const sig = new Date(d);

          if (recurrente === '1m') sig.setMonth(sig.getMonth() + 1);
          else if (recurrente === '3m') sig.setMonth(sig.getMonth() + 3);
          else if (recurrente === '6m') sig.setMonth(sig.getMonth() + 6);
          else if (recurrente === '1a') sig.setFullYear(sig.getFullYear() + 1);

          await AppState.agregarTurno({
            pacId: pid,
            tel,
            fecha: fechaStr(sig),
            hora,
            motivo,
            confirmado: false,
            estado: 'activo',
            recurrente,
            duracion,
            profesionalId: profesionalId || null,
            esSugerido: true
          });
        }

        mostrarMensaje(`Turno guardado para ${nombrePaciente}.`, 'success');
      }

      renderAll();
      cerrarModal('m-turno');
    } catch (e) {
      mostrarError('No se pudo guardar el turno. Revisá tu conexión e intentá de nuevo.');
    } finally {
      quitarBtnLoading('btn-guardar-turno');
    }
  }