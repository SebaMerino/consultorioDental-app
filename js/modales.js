// ==========================================
// CONTROL DE VENTANAS EMERGENTES (Modales)
// ==========================================

const disparadoresModal = new WeakMap();

function abrirModal(t) {
    if (t === 'turno' && (typeof turnoEditId === 'undefined' || turnoEditId === null)) {
      resetTurnoForm();
    }

    if (t === 'paciente') {
      resetPacienteForm();
    }

    const modal = document.getElementById('m-' + t);
    if (!modal) return;
    disparadoresModal.set(modal, document.activeElement);
    modal.classList.add('open');
    const primerControl = modal.querySelector('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]');
    if (primerControl) primerControl.focus();
  }
  
  function cerrarModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.classList.remove('open');
    if (id === 'm-turno' && typeof resetTurnoForm === 'function') {
      resetTurnoForm();
    } else if (id === 'm-paciente') {
      resetPacienteForm();
    }
    const disparador = disparadoresModal.get(modal);
    if (disparador && disparador.isConnected) disparador.focus();
  }
  
  // Listener genérico: Cierra el modal si se hace clic en el fondo difuminado
  document.querySelectorAll('.modal-bg').forEach(m => {
    m.addEventListener('click', function(e) {
      if (e.target === this) {
        cerrarModal(this.id);
      }
    });
  });

  document.addEventListener('keydown', function(e) {
    const modal = document.querySelector('.modal-bg.open');
    if (!modal) return;

    if (e.key === 'Escape') {
      cerrarModal(modal.id);
      return;
    }
    if (e.key !== 'Tab') return;

    const controles = [...modal.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')]
      .filter(elemento => elemento.getClientRects().length > 0);
    if (!controles.length) {
      e.preventDefault();
      modal.querySelector('.modal').focus();
      return;
    }

    const primero = controles[0];
    const ultimo = controles[controles.length - 1];
    if (e.shiftKey && (document.activeElement === primero || !modal.contains(document.activeElement))) {
      e.preventDefault();
      ultimo.focus();
    } else if (!e.shiftKey && document.activeElement === ultimo) {
      e.preventDefault();
      primero.focus();
    }
  });