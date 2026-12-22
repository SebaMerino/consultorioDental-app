const etiquetasHistorial = {
  nombre: 'nombre',
  dni: 'DNI',
  tel: 'teléfono',
  email: 'email',
  nac: 'fecha de nacimiento',
  obra_social: 'obra social',
  obs: 'observaciones',
  ausencias: 'ausencias',
  tratamientos: 'tratamientos',
  pagos: 'pagos',
  odontograma: 'odontograma',
  paciente_id: 'paciente',
  fecha: 'fecha',
  hora: 'hora',
  motivo: 'motivo',
  confirmado: 'confirmación',
  estado: 'estado',
  recurrente: 'recurrencia',
  duracion: 'duración',
  es_sugerido: 'sugerencia'
};

async function renderHistorialPaciente(id) {
  const contenedor = document.getElementById('dp-historial');
  if (!contenedor) return;
  // Historia clínica inalterable (asientos clínicos) arriba; abajo, el
  // registro técnico de qué campos de la ficha cambiaron.
  const hc = hcDisponible ? htmlHistoriaClinica(id) +
    '<div class="sec" style="margin-top:24px">' + icon('history') + 'Cambios en los datos de la ficha</div>' : '';
  contenedor.innerHTML = hc + '<div class="empty" role="status">Cargando historial…</div>';

  const { data, error } = await supabaseClient
    .from('auditoria_cambios')
    .select('id, action, changed_fields, created_at')
    .eq('entity_type', 'pacientes')
    .eq('record_id', id)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    console.error('Error cargando historial del paciente:', error.message);
    contenedor.innerHTML = hc + emptyState('alert', 'No se pudo cargar el historial', 'Aplicá supabase/migracion_mejoras.sql en Supabase y volvé a intentar.');
    return;
  }

  if (!data.length) {
    contenedor.innerHTML = hc + emptyState('history', 'Sin cambios registrados', 'Cada modificación de la ficha quedará registrada en esta línea de tiempo.');
    return;
  }

  contenedor.innerHTML = hc + '<ol class="history-list">' + data.map(item => {
    const fecha = new Date(item.created_at).toLocaleString('es-AR', {
      dateStyle: 'medium',
      timeStyle: 'short'
    });
    const accion = item.action === 'INSERT' ? 'Registro creado' :
      item.action === 'DELETE' ? 'Registro eliminado' : 'Datos actualizados';
    const campos = item.changed_fields
      .map(campo => etiquetasHistorial[campo] || campo.replace(/_/g, ' '))
      .join(', ');
    return '<li class="history-item">' +
      '<span class="history-dot" aria-hidden="true"></span>' +
      '<div><div class="history-title">' + accion + '</div>' +
      '<time class="history-date" datetime="' + escapeHtml(item.created_at) + '">' + escapeHtml(fecha) + '</time>' +
      (campos ? '<div class="history-fields">Campos: ' + escapeHtml(campos) + '</div>' : '') +
      '</div></li>';
  }).join('') + '</ol>';
}
