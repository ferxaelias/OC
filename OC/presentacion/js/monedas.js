import { $, elegirMoneda, esc } from './comun.js';

export function crearMonedas(estado) {
  function selector() {
    const lista = estado.monedas || [];
    const anterior = $('#moneda').value || 'MXN';
    $('#moneda').innerHTML = lista.map((m) => `<option value="${esc(m.codigo)}">${esc(m.codigo)} · ${esc(m.nombre)}</option>`).join('');
    $('#moneda').value = lista.some((m) => m.codigo === anterior) ? anterior : 'MXN';
    $('#moneda').disabled = !lista.length;
  }

  $('#moneda').addEventListener('change', (e) => elegirMoneda(e.target.value));

  return {
    actualizar: selector,
    limpiar() { $('#moneda').replaceChildren(); },
  };
}
