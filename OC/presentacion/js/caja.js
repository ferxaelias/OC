import { $, abrirDialogo, api, centavos, errorEn, esc, icono, importeMoneda, moneda, monedaBase, mostrarTicket, normal, notificar, urlFoto, vacio } from './comun.js';

export function crearCaja(estado, refrescar) {
  let carrito = new Map();
  let categoria = '';
  let pendiente = null;
  let enviando = false;
  let cotizacion = null;
  const claveLocal = (usuario) => `oc:caja:${usuario.usuario}`;
  const producto = (id) => estado.productos.find((p) => p.id === id);
  const lineas = () => [...carrito].map(([id, cantidad]) => ({ id, cantidad, precio: producto(id)?.precio ?? 0 }));
  const importe = (items) => items.reduce((s, l) => s + l.precio * l.cantidad, 0);

  function guardar() {
    if (estado.usuario) sessionStorage.setItem(claveLocal(estado.usuario), JSON.stringify({ carrito: [...carrito], pendiente }));
  }
  function entrar() {
    categoria = '';
    $('#buscar-caja').value = '';
    let anterior;
    try { anterior = JSON.parse(sessionStorage.getItem(claveLocal(estado.usuario)) || '{}'); } catch { anterior = {}; }
    carrito = new Map(Array.isArray(anterior.carrito) ? anterior.carrito : []);
    pendiente = anterior.pendiente || null;
    cotizacion = null;
    enviando = false;
  }
  function salir() {
    if (estado.usuario && !pendiente) sessionStorage.removeItem(claveLocal(estado.usuario));
    carrito.clear();
    pendiente = null;
    cotizacion = null;
    enviando = false;
  }
  function catalogo() {
    $('#categorias').innerHTML = ['', ...estado.categorias].map((c) => `<button data-categoria="${esc(c)}" aria-pressed="${categoria === c}">${esc(c || 'Todos')}</button>`).join('');
    const buscar = normal($('#buscar-caja').value);
    const filtrados = estado.productos.filter((p) => (!categoria || p.categoria === categoria) && normal(`${p.nombre} ${p.codigo}`).includes(buscar));
    $('#numero-productos').textContent = `${filtrados.length} ${filtrados.length === 1 ? 'artículo' : 'artículos'}`;
    $('#productos').innerHTML = filtrados.map((p) => `<button class="producto" data-agregar="${p.id}" ${!p.stock || pendiente ? 'disabled' : ''} aria-label="Agregar ${esc(p.nombre)}">
      <span class="imagen-producto tono-${esc(p.categoria)}">${p.fotoHash ? `<img src="${urlFoto(p)}" alt="" loading="lazy">` : `<svg class="arte" aria-hidden="true"><use href="/recursos/productos.svg#${esc(p.icono)}"/></svg>`}
        <span class="existencia${p.stock <= 5 ? ' baja' : ''}">${p.stock ? `${p.stock} uds.` : 'Agotado'}</span></span>
      <span class="datos-producto"><span class="sku">${esc(p.codigo)}${p.talla ? ` · T. ${esc(p.talla)}` : ''}</span><span class="nombre-producto">${esc(p.nombre)}</span>
        <span class="precio">${moneda(p.precio)}<span class="sumador">${icono('mas')}</span></span></span></button>`).join('') ||
      (estado.productos.length ? vacio('buscar', 'No encontramos productos', 'Prueba con otro nombre, código o categoría.') :
        vacio('inventario', 'El catálogo está vacío', 'Los artículos aparecerán cuando el administrador los agregue en Inventario.'));
  }
  function ticket() {
    const items = lineas();
    const total = importe(items);
    const cantidad = items.reduce((s, l) => s + l.cantidad, 0);
    const faltan = items.some((l) => l.cantidad > (producto(l.id)?.stock ?? 0));
    $('#lineas-ticket').innerHTML = items.map((l) => {
      const p = producto(l.id);
      return `<div class="renglon"><strong>${esc(p?.nombre || 'Producto no disponible')}</strong><span class="importe">${moneda(l.precio * l.cantidad)}</span>
        <span class="sku">${esc(p?.codigo)}${p?.talla ? ` · Talla ${esc(p.talla)}` : ''}${p?.garantia ? ` · Garantía ${p.garantia} meses` : ''} · ${moneda(l.precio)} c/u</span><div class="cantidad">
        <button data-delta="-1" data-id="${l.id}" aria-label="Restar una unidad de ${esc(p?.nombre)}" ${pendiente ? 'disabled' : ''}>${icono('menos')}</button>
        <span class="marca-cantidad">${l.cantidad}</span>
        <button data-delta="1" data-id="${l.id}" aria-label="Sumar una unidad de ${esc(p?.nombre)}" ${pendiente || l.cantidad >= Math.min(p?.stock ?? 0, 999) ? 'disabled' : ''}>${icono('mas')}</button></div>
        ${l.cantidad > (p?.stock ?? 0) ? `<small>Disponibles: ${p?.stock ?? 0}. Ajusta la cantidad.</small>` : ''}</div>`;
    }).join('') || vacio('ventas', 'Tu ticket está vacío', 'Selecciona un producto del catálogo para comenzar.');
    $('#unidades').textContent = cantidad;
    $('#total').textContent = moneda(total);
    $('#vaciar').disabled = !cantidad || Boolean(pendiente);
    $('#cobrar').disabled = enviando || (!pendiente && (!estado.sistema?.encendido || !cantidad || faltan || total > 2000000000));
    $('#cobrar span').textContent = enviando ? 'Registrando…' : pendiente ? 'Verificar cobro' : 'Cobrar venta';
    errorEn($('#nota-caja'), pendiente && !enviando ? 'Hay un cobro sin confirmar. Verifícalo antes de iniciar otra venta.' :
      total > 2000000000 ? 'El total supera el límite de la caja.' : '');
    $('#atajo-ticket').hidden = !cantidad || estado.vista !== 'caja';
    $('#atajo-ticket span').textContent = `${cantidad} · ${moneda(total)}`;
  }
  function cambiar(id, delta) {
    if (pendiente || enviando) return;
    const p = producto(id);
    if (delta > 0) {
      if (!p) return notificar('Ese producto ya no está disponible en el catálogo.', true);
      const tope = Math.min(p.stock, 999);
      if ((carrito.get(id) || 0) + delta > tope) {
        return notificar(p.stock === 0 ? `${p.nombre} está agotado.` :
          `Solo quedan ${p.stock} unidades de ${p.nombre} en existencia.`, true);
      }
      if (!carrito.has(id) && carrito.size >= 100) return notificar('El ticket admite 100 productos distintos.', true);
    }
    const cantidad = (carrito.get(id) || 0) + delta;
    if (cantidad > 0) carrito.set(id, cantidad); else carrito.delete(id);
    guardar();
    if (delta > 0 && p) notificar(`${p.nombre} se agregó al ticket.`);
    ticket();
  }
  function actualizar() {
    catalogo();
    ticket();
    $('#aviso-sistema').hidden = estado.sistema?.encendido !== false;
    if (cotizacion && !pendiente && $('#dialogo').open && $('#form-pago')) {
      const cambio = cotizacion.some((l) => producto(l.id)?.precio !== l.precio || (producto(l.id)?.stock ?? 0) < l.cantidad);
      if (cambio || !estado.sistema?.encendido) {
        $('#dialogo').close();
        cotizacion = null;
        notificar(estado.sistema?.encendido ? 'Cambió el inventario. Revisa tu ticket antes de cobrar.' :
          'Los cobros no están habilitados. Tu ticket se conserva.', true);
      }
    }
  }
  async function enviar() {
    if (!pendiente || enviando) return;
    const usuario = estado.usuario;
    const operacion = pendiente;
    enviando = true;
    const d = $('#dialogo');
    d.dataset.ocupado = 'si';
    if ($('#confirmar-pago')) $('#confirmar-pago').disabled = true;
    ticket();
    try {
      const v = await api('/ventas', 'POST', operacion);
      if (usuario !== estado.usuario) return;
      pendiente = null;
      carrito.clear();
      guardar();
      mostrarTicket(v, true, (datos) => api(`/ventas/${v.id}`, 'PUT', datos));
    } catch (e) {
      if (usuario !== estado.usuario) return;
      if (e.estado >= 400 && e.estado < 500 && e.estado !== 401) pendiente = null;
      guardar();
      if (d.open) d.close();
      notificar(pendiente ? 'No se recibió confirmación. Usa «Verificar cobro» para consultar la misma operación sin duplicarla.' : e.message, true);
    } finally {
      if (usuario === estado.usuario) {
        enviando = false;
        d.dataset.ocupado = '';
        cotizacion = null;
        actualizar();
        void refrescar();
      }
    }
  }
  function pagar() {
    if (pendiente) return void enviar();
    if (!carrito.size || $('#cobrar').disabled) return;
    cotizacion = lineas();
    const total = importe(cotizacion);
    const equivalentes = ['USD', 'EUR', 'GTQ'].filter((c) => estado.monedas?.some((m) => m.codigo === c))
      .map((c) => `${c} ${importeMoneda(total, c)}`).join(' · ');
    abrirDialogo('CAJA / COBRO', 'Cobrar ticket', `<form id="form-pago">
      <div class="pago-total total"><span>Total a cobrar</span><strong>${moneda(total)}</strong><small class="equivalente">≈ ${monedaBase(total)} MXN</small>
        ${equivalentes ? `<small class="equivalente">${equivalentes}</small>` : ''}</div>
      <div class="lineas-cobro">${cotizacion.map((l) => {
        const p = producto(l.id);
        return `<div class="renglon-cobro"><span>${esc(p?.nombre || 'Producto')} × ${l.cantidad} <b>${moneda(l.precio * l.cantidad)}</b></span>
          <button type="button" class="solo-icono" data-quitar-linea="${l.id}" aria-label="Quitar ${esc(p?.nombre)} del ticket">${icono('cerrar')}</button></div>`;
      }).join('')}</div>
      <label class="etiqueta-campo">Forma de pago<select name="metodo" class="entrada">
        <option value="efectivo" selected>Efectivo</option><option value="tarjeta">Tarjeta</option>
        <option value="transferencia">Transferencia</option><option value="otro">Otro</option></select></label>
      <div id="pago-efectivo"><label class="rotulo" for="recibido">Efectivo recibido (MXN)</label><div class="campo-importe"><input class="entrada" type="text" id="recibido" inputmode="decimal" autocomplete="off" placeholder="0.00"><button type="button" class="secundario" id="exacto">Exacto</button></div>
        <div class="linea-resumen cambio-previo"><span>Cambio (MXN)</span><b id="cambio-previo">—</b></div></div>
      <div class="campos datos-extra">
        <label class="etiqueta-campo">Cliente<input name="cliente" class="entrada" maxlength="90" placeholder="Nombre del cliente (opcional)"></label>
        <label class="etiqueta-campo">Referencia<input name="referencia" class="entrada" maxlength="80" placeholder="Autorización, folio o últimos dígitos"></label>
        <label class="etiqueta-campo">Nota<textarea name="nota" class="entrada" rows="2" maxlength="160" placeholder="Nota interna del ticket (opcional)"></textarea></label>
      </div>
      <p class="nota aviso-tarjeta" id="pago-tarjeta" hidden>Confirma el pago en tu terminal o app antes de registrar. OC no procesa el cobro.</p>
      <div class="modal-acciones"><button type="button" class="secundario" data-cerrar>Volver</button><button class="primario" id="confirmar-pago">Confirmar cobro ${icono('ok')}</button></div></form>`);
    const form = $('#form-pago');
    const entrada = $('#recibido');
    function calcular() {
      const efectivo = form.elements.metodo.value === 'efectivo';
      $('#pago-efectivo').hidden = !efectivo;
      $('#pago-tarjeta').hidden = efectivo;
      const recibido = centavos(entrada.value);
      $('#cambio-previo').textContent = recibido >= total ? monedaBase(recibido - total) : '—';
      $('#confirmar-pago').disabled = efectivo && !(recibido >= total && recibido <= 2000000000);
    }
    form.addEventListener('input', calcular);
    form.addEventListener('change', calcular);
    form.addEventListener('click', (e) => {
      const q = e.target.closest('[data-quitar-linea]');
      if (!q) return;
      carrito.delete(Number(q.dataset.quitarLinea));
      cotizacion = lineas();
      guardar();
      ticket();
      $('#dialogo').close();
      if (carrito.size) pagar();
    });
    $('#exacto').addEventListener('click', () => { entrada.value = (total / 100).toFixed(2); calcular(); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (pendiente || !cotizacion || !estado.sistema?.encendido || $('#confirmar-pago').disabled) return;
      const metodo = form.elements.metodo.value;
      const recibido = metodo === 'efectivo' ? centavos(entrada.value) : null;
      const datos = {
        cliente: form.elements.cliente.value, referencia: form.elements.referencia.value, nota: form.elements.nota.value,
      };
      // Conserva la misma operación si se pierde la respuesta, incluso al recargar la pestaña.
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
      const clave = [...bytes].map((n, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + n.toString(16).padStart(2, '0')).join('');
      pendiente = { clave, metodo, recibido, lineas: cotizacion, ...datos };
      guardar();
      void enviar();
    });
    calcular();
    entrada.focus();
  }
  $('#categorias').addEventListener('click', (e) => {
    const boton = e.target.closest('[data-categoria]');
    if (boton) { categoria = boton.dataset.categoria; catalogo(); }
  });
  function confirmarAgregar(id) {
    const p = producto(id);
    if (!p || !p.stock || pendiente || enviando) return;
    abrirDialogo('CAJA / TICKET', 'Agregar al ticket', `<div class="confirmar-producto">
      <strong>${esc(p.nombre)}</strong>
      <p class="descripcion">${esc(p.codigo)}${p.talla ? ` · Talla ${esc(p.talla)}` : ''} · ${esc(p.categoria)} · ${moneda(p.precio)} c/u<br>Existencias: ${p.stock} uds.</p>
      <p class="nota">¿Seguro que quieres agregar este producto al ticket?</p>
      <div class="modal-acciones"><button type="button" class="secundario" data-cerrar>Cancelar</button>
      <button type="button" class="primario" id="confirmar-agregar">Agregar ${icono('ok')}</button></div></div>`);
    $('#confirmar-agregar').addEventListener('click', () => { $('#dialogo').close(); cambiar(id, 1); });
  }
  $('#productos').addEventListener('click', (e) => {
    const b = e.target.closest('[data-agregar]');
    if (b) confirmarAgregar(Number(b.dataset.agregar));
  });
  $('#lineas-ticket').addEventListener('click', (e) => {
    const b = e.target.closest('[data-delta]');
    if (b) cambiar(Number(b.dataset.id), Number(b.dataset.delta));
  });
  $('#buscar-caja').addEventListener('input', catalogo);
  $('#buscar-caja').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const p = estado.productos.find((p) => normal(p.codigo) === normal(e.target.value));
    if (p) { cambiar(p.id, 1); e.target.select(); }
  });
  $('#vaciar').addEventListener('click', () => {
    abrirDialogo('CAJA / TICKET', '¿Vaciar el ticket?', '<p class="descripcion">Se quitarán los productos de esta venta sin modificar el inventario.</p><div class="modal-acciones"><button class="secundario" data-cerrar>Volver</button><button class="primario" id="confirmar-vaciar">Vaciar ticket</button></div>');
    $('#confirmar-vaciar').addEventListener('click', () => { carrito.clear(); guardar(); ticket(); $('#dialogo').close(); });
  });
  $('#cobrar').addEventListener('click', pagar);
  return { entrar, salir, actualizar };
}
