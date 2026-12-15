import { $, api, icono, moneda, tablaTickets, vacio } from './comun.js';

const fechaCorta = (s) => s.split('-').reverse().join('/');
const rango = (p) => p.desde === p.hasta ? fechaCorta(p.desde) : `${fechaCorta(p.desde)} – ${fechaCorta(p.hasta)}`;
const numero = (n) => n.toLocaleString('es-MX');

export function crearInformes(estado, verVentas) {
  let periodo = 'dia', referencia = '', ultimo = null;
  let paginas = [null], siguiente = null, revision = 0, temporizador;
  const admin = () => estado.usuario?.rol === 'admin';
  function dibujarInforme(r) {
    ultimo = r;
    $('#fecha-informe').value = r.referencia;
    $('#fecha-informe').max = r.hoy;
    $('#informe-atras').disabled = false;
    $('#informe-mas').disabled = r.siguiente > r.hoy;
    $('#rango-informe').textContent = `Seleccionado: ${rango(r.actual)} · Anterior: ${rango(r.anterior)} · Hora de la tienda: ${r.zona}`;
    const metricas = [['Importe vendido', 'total', moneda], ['Tickets', 'tickets', numero], ['Unidades', 'unidades', numero], ['Ticket promedio', 'promedio', moneda]];
    $('#resultado-informe').innerHTML = `<div class="metricas-informe">${metricas.map(([titulo, clave, formato]) => `<article class="indicador">
      <span>${titulo}</span><b>${formato(r.actual[clave])}</b><small>Anterior: ${formato(r.anterior[clave])}</small></article>`).join('')}</div>
      <div class="panel-tabla"><div class="herramientas"><div><h2>Formas de pago</h2><p class="nota">${r.actual.tickets ? 'Importes registrados en MXN.' : 'No hay ventas en el periodo seleccionado.'}</p></div><button class="secundario" id="tickets-periodo">Ver tickets del periodo</button></div>
      <div class="tabla-scroll"><table><thead><tr><th>Pago</th><th>Seleccionado</th><th>Anterior</th></tr></thead><tbody>
      ${[['efectivo', 'Efectivo'], ['tarjeta', 'Tarjeta']].map(([k, t]) => `<tr><td>${icono(k)} ${t}</td><td class="importe">${moneda(r.actual[k])}</td><td class="importe">${moneda(r.anterior[k])}</td></tr>`).join('')}</tbody></table></div></div>`;
  }
  async function actualizar() {
    const version = ++revision, vista = estado.vista;
    if (!admin() || !['estadisticas', 'ventas'].includes(vista)) return;
    const vigente = () => version === revision && admin() && estado.vista === vista;
    try {
      if (vista === 'estadisticas') {
        const p = new URLSearchParams({ periodo });
        if (referencia) p.set('fecha', referencia);
        const r = await api(`/estadisticas?${p}`);
        if (vigente()) dibujarInforme(r);
      } else {
        const p = new URLSearchParams({ desde: $('#archivo-desde').value, hasta: $('#archivo-hasta').value, q: $('#buscar-ventas').value.trim() });
        if (paginas.at(-1)) p.set('antes', paginas.at(-1));
        const r = await api(`/historial?${p}`);
        if (!vigente()) return;
        siguiente = r.siguiente;
        $('#archivo-mas').disabled = !siguiente;
        $('#archivo-atras').disabled = paginas.length === 1;
        $('#pagina-historial').textContent = `Página ${paginas.length} · ${r.ventas.length} tickets`;
        $('#alcance-ventas').textContent = `Archivo completo · Hora de la tienda: ${r.zona}`;
        $('#tabla-ventas').innerHTML = r.ventas.length ? tablaTickets(r.ventas, r.zona) :
          vacio('ventas', 'No hay ventas en esta consulta', 'Quita los filtros para ver todos los tickets guardados.');
      }
    } catch (e) {
      if (!vigente()) return;
      if (vista === 'estadisticas') {
        ultimo = null;
        $('#resultado-informe').replaceChildren();
        $('#rango-informe').textContent = e.message;
        $('#informe-atras').disabled = $('#informe-mas').disabled = true;
      } else {
        $('#tabla-ventas').replaceChildren();
        $('#pagina-historial').textContent = e.message;
        $('#archivo-mas').disabled = true;
        $('#archivo-atras').disabled = paginas.length === 1;
      }
    }
  }
  function cambiarPeriodo(fecha) {
    referencia = fecha;
    ultimo = null;
    $('#informe-atras').disabled = $('#informe-mas').disabled = true;
    $('#rango-informe').textContent = 'Consultando el periodo…';
    $('#resultado-informe').replaceChildren();
    void actualizar();
  }
  function controles() {
    for (const b of $('#periodos').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.periodo === periodo));
  }
  function filtrar() {
    if (!admin()) return;
    revision++;
    paginas = [null]; siguiente = null;
    $('#archivo-atras').disabled = $('#archivo-mas').disabled = true;
    clearTimeout(temporizador);
    temporizador = setTimeout(actualizar, 180);
  }
  $('#periodos').addEventListener('click', (e) => {
    const b = e.target.closest('[data-periodo]');
    if (b) { periodo = b.dataset.periodo; controles(); cambiarPeriodo(referencia); }
  });
  $('#fecha-informe').addEventListener('change', (e) => cambiarPeriodo(e.target.value));
  $('#informe-hoy').addEventListener('click', () => cambiarPeriodo(''));
  $('#informe-atras').addEventListener('click', () => { if (ultimo) cambiarPeriodo(ultimo.anterior.desde); });
  $('#informe-mas').addEventListener('click', () => { if (ultimo) cambiarPeriodo(ultimo.siguiente); });
  $('#buscar-ventas').addEventListener('input', filtrar);
  for (const s of ['#archivo-desde', '#archivo-hasta']) $(s).addEventListener('change', filtrar);
  $('#archivo-limpiar').addEventListener('click', () => { $('#buscar-ventas').value = $('#archivo-desde').value = $('#archivo-hasta').value = ''; filtrar(); });
  function pagina(avance) {
    if (avance && siguiente) paginas.push(siguiente); else if (!avance && paginas.length > 1) paginas.pop(); else return;
    $('#archivo-atras').disabled = $('#archivo-mas').disabled = true;
    void actualizar();
  }
  $('#archivo-mas').addEventListener('click', () => pagina(true));
  $('#archivo-atras').addEventListener('click', () => pagina(false));
  $('#resultado-informe').addEventListener('click', (e) => {
    if (!e.target.closest('#tickets-periodo') || !ultimo || !admin()) return;
    clearTimeout(temporizador); paginas = [null]; siguiente = null;
    $('#archivo-desde').value = ultimo.actual.desde; $('#archivo-hasta').value = ultimo.actual.hasta; $('#buscar-ventas').value = '';
    verVentas();
  });
  return {
    actualizar,
    comprobarDia() {
      if (estado.vista !== 'estadisticas' || !ultimo || referencia) return;
      const hoy = new Intl.DateTimeFormat('sv-SE', { timeZone: ultimo.zona }).format(new Date());
      if (hoy !== ultimo.hoy) void actualizar();
    },
    limpiar() {
      revision++; clearTimeout(temporizador);
      paginas = [null]; siguiente = ultimo = null; periodo = 'dia'; referencia = '';
      $('#archivo-desde').value = $('#archivo-hasta').value = $('#fecha-informe').value = '';
      $('#tabla-ventas').replaceChildren(); $('#resultado-informe').replaceChildren();
      $('#pagina-historial').textContent = $('#alcance-ventas').textContent = $('#rango-informe').textContent = '';
      $('#menu-estadisticas').hidden = $('#filtros-historial').hidden = $('#paginacion-historial').hidden = !admin();
      controles();
    },
  };
}
