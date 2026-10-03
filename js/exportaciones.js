function valorSeguroCSV(value) {
  const text = String(value ?? '');
  const protegido = /^[\s\u0000-\u001F\u007F-\u009F]*[=+\-@]/u.test(text) ? "'" + text : text;
  return '"' + protegido.replace(/"/g, '""') + '"';
}

function construirCSV(encabezados, filas) {
  return '\uFEFF' + [encabezados, ...filas]
    .map(fila => fila.map(valorSeguroCSV).join(','))
    .join('\r\n');
}

function descargarCSV(nombre, contenido) {
  const blob = new Blob([contenido], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  enlace.hidden = true;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function puedeExportarDatos() {
  if (typeof getCurrentUser === 'function' && getCurrentUser()) return true;
  mostrarError('Iniciá sesión para exportar datos.');
  return false;
}

function exportarPacientesCSV() {
  if (!puedeExportarDatos()) return;
  if (!pacientes.length) return mostrarError('No hay pacientes para exportar.');
  if (!confirm('Se descargará un archivo con datos personales y de contacto de los pacientes. Guardalo en un lugar seguro. ¿Continuar?')) return;

  const encabezados = ['Nombre', 'DNI', 'Teléfono', 'Email', 'Fecha de nacimiento', 'Obra social'];
  const filas = pacientes.map(p => [
    p.nombre, p.dni, p.tel, p.email, p.nac, p.obraSocial
  ]);
  descargarCSV('pacientes-' + fechaStr(new Date()) + '.csv', construirCSV(encabezados, filas));
  mostrarMensaje('Archivo de pacientes descargado.', 'success');
}

function exportarTurnosCSV() {
  if (!puedeExportarDatos()) return;
  if (!turnos.length) return mostrarError('No hay turnos para exportar.');
  if (!confirm('Se descargará un archivo con datos de contacto y turnos de pacientes. Guardalo en un lugar seguro. ¿Continuar?')) return;

  const encabezados = ['Fecha', 'Hora', 'Paciente', 'Teléfono', 'Email', 'Motivo', 'Estado', 'Confirmado'];
  const filas = turnos
    .slice()
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.hora.localeCompare(b.hora))
    .map(t => {
      const paciente = pacientes.find(p => p.id === t.pacId);
      return [
        t.fecha,
        t.hora,
        paciente ? paciente.nombre : 'Paciente',
        paciente ? paciente.tel : t.tel,
        paciente ? paciente.email : '',
        t.motivo,
        t.estado,
        t.confirmado ? 'Sí' : 'No'
      ];
    });
  descargarCSV('turnos-' + fechaStr(new Date()) + '.csv', construirCSV(encabezados, filas));
  mostrarMensaje('Archivo de turnos descargado.', 'success');
}
