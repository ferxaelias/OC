export const $ = (selector) => document.querySelector(selector);
export const esc = (valor) => String(valor ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
export const icono = (nombre) => `<svg class="icono" aria-hidden="true"><use href="/recursos/iconos.svg#${esc(nombre)}"/></svg>`;
const formatoMoneda = new Map();
const divisas = { codigo: 'MXN', tasas: new Map() };
function formato(codigo) {
  if (!formatoMoneda.has(codigo)) formatoMoneda.set(codigo,
    new Intl.NumberFormat('es-MX', { style: 'currency', currency: codigo }));
  return formatoMoneda.get(codigo);
}
export function configurarMonedas(monedas) {
  divisas.tasas = new Map(monedas.map((m) => [m.codigo, Number(m.tasa)]));
  const primera = divisas.tasas.get(divisas.codigo);
  if (!primera) divisas.codigo = 'MXN';
}
export function elegirMoneda(codigo) {
  if (!divisas.tasas.has(codigo) || codigo === divisas.codigo) return;
  divisas.codigo = codigo;
  window.dispatchEvent(new CustomEvent('oc:moneda', { detail: codigo }));
}
export const monedaActual = () => divisas.codigo;
export const tasaMoneda = (codigo) => divisas.tasas.get(codigo) || 1;
const fechaLocal = new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short' });
export const moneda = (centavos) => formato(divisas.codigo).format(centavos / 100 * (divisas.tasas.get(divisas.codigo) || 1));
export const monedaBase = (centavos) => formato('MXN').format(centavos / 100);
export const importeMoneda = (centavosMXN, codigo) => formato(codigo).format(centavosMXN / 100 * tasaMoneda(codigo));
export const fecha = (valor) => fechaLocal.format(new Date(valor));
export const folio = (id) => `OC-${String(id).padStart(6, '0')}`;
export const urlFoto = (p) => p?.fotoHash ? `/api/productos/${p.id}/foto?v=${encodeURIComponent(p.fotoHash)}` : '';
export const normal = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
export const vacio = (dibujo, titulo, texto) => `<div class="vacio"><span class="emblema">${icono(dibujo)}</span><strong>${esc(titulo)}</strong><p>${esc(texto)}</p></div>`;

export function tablaTickets(lista, zona) {
  const reloj = zona ? new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short', timeZone: zona }) : fechaLocal;
  return `<table aria-label="Historial de ventas"><thead><tr><th>Ticket</th><th>Fecha y hora</th><th>Operador</th><th>Pago</th><th>Total</th><th>Detalle</th></tr></thead>
    <tbody>${lista.map((v) => `<tr><td class="folio">${folio(v.id)}</td><td>${esc(reloj.format(new Date(v.fecha)))}</td><td>${esc(v.operador)}</td>
      <td><span class="ficha">${icono(v.metodo === 'tarjeta' ? 'tarjeta' : 'efectivo')}${v.metodo === 'tarjeta' ? 'Tarjeta' : 'Efectivo'}</span></td>
      <td class="importe">${moneda(v.total)}</td><td><button class="ver-ticket" data-ticket="${v.id}" aria-label="Ver ticket ${folio(v.id)}">Ver ticket</button></td></tr>`).join('')}</tbody></table>`;
}

export function centavos(valor) {
  const m = /^(\d{1,8})(?:[.,](\d{1,2}))?$/.exec(String(valor).trim());
  return m ? Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0')) : NaN;
}

export async function api(ruta, metodo = 'GET', datos) {
  let res;
  try {
    res = await fetch(`/api${ruta}`, {
      method: metodo, cache: 'no-store', credentials: 'same-origin',
      headers: datos === undefined ? {} : { 'Content-Type': 'application/json' },
      body: datos === undefined ? undefined : JSON.stringify(datos),
    });
  } catch {
    throw new Error('No se pudo conectar con OC. Comprueba que el servidor esté encendido.');
  }
  if (!res.ok) {
    const contenido = await res.json().catch(() => ({}));
    if (res.status === 401 && ruta !== '/sesion') window.dispatchEvent(new Event('sesion-vencida'));
    throw Object.assign(new Error(contenido.error || 'No se pudo completar la operación.'), { estado: res.status });
  }
  return res.status === 204 ? null : res.json();
}

let temporizador;
export function notificar(texto, fallo = false) {
  const avisos = $('#avisos');
  clearTimeout(temporizador);
  avisos.innerHTML = `<div class="aviso${fallo ? ' fallo' : ''}">${esc(texto)}</div>`;
  temporizador = setTimeout(() => avisos.replaceChildren(), fallo ? 7000 : 3200);
}

export function errorEn(elemento, texto = '') {
  elemento.textContent = texto;
  elemento.hidden = !texto;
}

export function abrirDialogo(etiqueta, titulo, contenido) {
  const d = $('#dialogo');
  if (d.open) d.close();
  d.dataset.ocupado = '';
  d.innerHTML = `<header class="modal-cabeza"><div><p class="sobrelinea"><i></i>${esc(etiqueta)}</p>
    <h2 id="titulo-dialogo">${esc(titulo)}</h2></div><button class="solo-icono" data-cerrar aria-label="Cerrar ventana">${icono('cerrar')}</button></header>
    <div class="modal-cuerpo">${contenido}</div>`;
  d.showModal();
  return d;
}

export function prepararDialogo() {
  const d = $('#dialogo');
  d.addEventListener('click', (e) => {
    if (e.target.closest('[data-cerrar]') && !d.dataset.ocupado) d.close();
  });
  d.addEventListener('cancel', (e) => { if (d.dataset.ocupado) e.preventDefault(); });
}

const nombreMetodo = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia', otro: 'Otro' };

export function mostrarTicket(v, nuevo = false, alEditar = null) {
  abrirDialogo(nuevo ? 'COBRO CONFIRMADO' : 'ARCHIVO DE VENTAS', nuevo ? 'Venta registrada' : 'Detalle del ticket', `
    <div class="cabecera-folio"><img src="/recursos/marca.svg" alt="OC" width="41" height="35"><b>${folio(v.id)}</b>
      <p>${esc(fecha(v.fecha))} · Atendió: ${esc(v.operador)}</p></div>
    ${v.lineas.map((l) => `<div class="detalle-venta"><span><b>${esc(l.nombre)}</b><small>${esc(l.codigo)}${l.talla ? ` · Talla ${esc(l.talla)}` : ''}${l.garantia ? ` · Garantía ${l.garantia} meses` : ''} · ${l.cantidad} × ${moneda(l.precio)}</small></span><span class="importe">${moneda(l.cantidad * l.precio)}</span></div>`).join('')}
    <div class="total"><span>Total ${esc(monedaActual())}</span><strong>${moneda(v.total)}</strong><small class="equivalente">≈ ${monedaBase(v.total)} MXN</small></div>
    <div class="datos-pago"><div class="linea-resumen"><span>Forma de pago</span><b>${nombreMetodo[v.metodo] || esc(v.metodo)}</b></div>
    ${v.cliente ? `<div class="linea-resumen"><span>Cliente</span><b>${esc(v.cliente)}</b></div>` : ''}
    ${v.referencia ? `<div class="linea-resumen"><span>Referencia</span><b>${esc(v.referencia)}</b></div>` : ''}
    ${v.nota ? `<div class="linea-resumen"><span>Nota</span><b>${esc(v.nota)}</b></div>` : ''}
    ${v.metodo === 'efectivo' ? `<div class="linea-resumen"><span>Recibido (MXN)</span><b>${monedaBase(v.recibido)}</b></div><div class="linea-resumen"><span>Cambio (MXN)</span><b>${monedaBase(v.cambio)}</b></div>` : ''}</div>
    <p class="leyenda-ticket">Comprobante interno · No fiscal</p>
    <div class="modal-acciones">${alEditar ? `<button class="secundario" id="editar-ticket">${icono('editar')} Editar datos</button>` : ''}<button class="secundario" id="imprimir">${icono('imprimir')} Imprimir</button><button class="primario" data-cerrar>Listo ${icono('ok')}</button></div>`);
  $('#imprimir').addEventListener('click', () => window.print());
  if (alEditar) $('#editar-ticket').addEventListener('click', () => editarTicketDialog(v, alEditar));
}

export function editarTicketDialog(v, alGuardar) {
  const d = abrirDialogo('TICKET / DATOS', `Editar ${folio(v.id)}`, `<form id="form-ticket">
    <div class="campos">
      <label class="etiqueta-campo">Cliente<input name="cliente" class="entrada" maxlength="90" value="${esc(v.cliente)}" placeholder="Nombre del cliente (opcional)"></label>
      <label class="etiqueta-campo">Referencia<input name="referencia" class="entrada" maxlength="80" value="${esc(v.referencia)}" placeholder="Folio, autorización o últimos dígitos"></label>
      <label class="etiqueta-campo">Nota<textarea name="nota" class="entrada" rows="2" maxlength="160" placeholder="Nota interna del ticket (opcional)">${esc(v.nota)}</textarea></label>
    </div>
    <p class="error-form" id="error-ticket" role="alert" hidden></p>
    <div class="modal-acciones"><button type="button" class="secundario" data-cerrar>Cancelar</button>
    <button class="primario" id="guardar-ticket">Guardar cambios ${icono('ok')}</button></div></form>`);
  $('#form-ticket').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (d.dataset.ocupado) return;
    d.dataset.ocupado = 'si';
    try {
      const actualizado = await alGuardar(Object.fromEntries(new FormData($('#form-ticket'))));
      d.close();
      mostrarTicket(actualizado);
    } catch (err) {
      errorEn($('#error-ticket'), err.message);
    } finally {
      d.dataset.ocupado = '';
    }
  });
}
