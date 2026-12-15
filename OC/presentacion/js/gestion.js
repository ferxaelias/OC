import { $, abrirDialogo, api, centavos, errorEn, esc, fecha, folio, icono, moneda, monedaBase, mostrarTicket, normal, notificar, tablaTickets, tasaMoneda, urlFoto, vacio } from './comun.js';
import { campoFoto, prepararCampoFoto } from './foto.js';

export function crearGestion(estado, refrescar) {
  const esAdmin = () => estado.usuario?.rol === 'admin';
  const fichaStock = (p) => p.stock === 0 ? 'Agotado' : p.stock <= 5 ? 'Stock bajo' : 'Disponible';
  let soloBajo = false;
  let categoriaInv = 'Todas';
  let ajustando = false;
  let vistaInv = 'tarjetas';

  function inventario() {
    const todos = estado.productos;
    const datos = [
      ['Productos', todos.length, 'inventario'],
      ['Unidades en stock', todos.reduce((s, p) => s + p.stock, 0), 'capas'],
      ['Agotados', todos.filter((p) => p.stock === 0).length, 'alerta'],
      ['Stock bajo (≤ 5)', todos.filter((p) => p.stock > 0 && p.stock <= 5).length, 'filtro'],
    ];
    $('#indicadores').innerHTML = datos.map(([t, n, i]) => `<div class="indicador"><span>${t}</span><b>${n.toLocaleString('es-MX')}</b>${icono(i)}</div>`).join('');
    const q = normal($('#buscar-inventario').value);
    const lista = todos.filter((p) =>
      (categoriaInv === 'Todas' || p.categoria === categoriaInv) &&
      (!soloBajo || p.stock <= 5) &&
      normal(`${p.codigo} ${p.nombre} ${p.categoria} ${p.talla}`).includes(q));
    $('#stock-bajo').setAttribute('aria-pressed', String(soloBajo));
    $('#inventario-categoria').innerHTML = ['Todas', ...estado.categorias]
      .map((c) => `<option value="${esc(c)}" ${c === categoriaInv ? 'selected' : ''}>${esc(c)}</option>`).join('');
    const vacioLista = todos.length ? vacio('filtro', 'Sin productos en esta vista', 'Prueba otro término, categoría o desactiva el filtro de stock bajo.') :
      vacio('inventario', 'Tu inventario está vacío', esAdmin() ? 'Pulsa Nuevo producto para cargar tu primer artículo, con o sin foto.' : 'El administrador puede agregar productos al catálogo.');
    $('#vista-tarjetas').innerHTML = lista.length ? lista.map((p) => `<button type="button" class="perfil-producto" data-perfil="${p.id}">
      <span class="imagen-producto tono-${esc(p.categoria)} grande">${p.fotoHash ? `<img src="${urlFoto(p)}" alt="" loading="lazy">` : `<svg class="arte" aria-hidden="true"><use href="/recursos/productos.svg#${esc(p.icono)}"/></svg>`}
        <span class="existencia${p.stock <= 5 ? ' baja' : ''}">${p.stock ? `${p.stock} uds.` : 'Agotado'}</span></span>
      <span class="datos-producto perfil-datos"><span class="sku">${esc(p.codigo)} · ${esc(p.categoria)}</span>
        <span class="nombre-producto">${esc(p.nombre)}</span>
        ${p.talla ? `<span class="sku">Talla ${esc(p.talla)}</span>` : ''}
        <span class="precio-perfil">${moneda(p.precio)}</span>
        <span class="ficha${p.stock === 0 || p.stock <= 5 ? ' baja' : ''}">${fichaStock(p)} · ${p.stock} uds.</span>
        ${p.garantia ? `<span class="sku">Garantía ${p.garantia} meses</span>` : ''}</span></button>`).join('') : vacioLista;
    $('#tabla-inventario').innerHTML = lista.length ? `<table aria-label="Productos en inventario"><thead><tr>
      <th>Producto / Código</th><th>Categoría</th><th>Talla</th><th>Precio</th><th>Existencias</th><th>Estado</th>${esAdmin() ? '<th>Acciones</th>' : ''}</tr></thead><tbody>
      ${lista.map((p) => `<tr><td><div class="identidad-producto">${p.fotoHash ? `<img src="${urlFoto(p)}" alt="" loading="lazy">` : ''}<span><span class="celda-producto">${esc(p.nombre)}</span><small class="codigo">${esc(p.codigo)}</small></span></div></td>
        <td>${esc(p.categoria)}</td><td>${esc(p.talla || '—')}</td><td class="importe">${moneda(p.precio)}</td>
        <td>${esAdmin() ? `<input class="entrada stock-edit" data-stock="${p.id}" type="number" min="0" max="999999" step="1" value="${p.stock}" aria-label="Existencias de ${esc(p.nombre)}">` : `<span class="ficha">${p.stock} uds.</span>`}</td>
        <td><span class="ficha${p.stock === 0 || p.stock <= 5 ? ' baja' : ''}">${fichaStock(p)}</span></td>
        ${esAdmin() ? `<td><div class="acciones-fila"><button class="secundario" data-guardar-stock="${p.id}" ${ajustando ? 'disabled' : ''}>Guardar</button>
          <button class="solo-icono" data-editar="${p.id}" aria-label="Editar ${esc(p.nombre)}">${icono('editar')}</button></div></td>` : ''}</tr>`).join('')}</tbody></table>` : vacioLista;
    $('#toggle-vista').hidden = !esAdmin();
    $('#vista-tarjetas').hidden = vistaInv !== 'tarjetas';
    $('#vista-tabla').hidden = !(esAdmin() && vistaInv === 'tabla');
    for (const b of document.querySelectorAll('#toggle-vista [data-vista-inv]')) {
      b.setAttribute('aria-pressed', String(b.dataset.vistaInv === vistaInv));
    }
  }

  function perfil(p) {
    if (!p) return;
    const d = abrirDialogo('INVENTARIO / PERFIL', p.nombre, `<div class="perfil-detalle">
      <div class="imagen-producto perfil-foto tono-${esc(p.categoria)}">${p.fotoHash ? `<img src="${urlFoto(p)}" alt="${esc(p.nombre)}">` : `<svg class="arte" aria-hidden="true"><use href="/recursos/productos.svg#${esc(p.icono)}"/></svg>`}</div>
      <dl class="ficha-detalle">
        <div><dt>Código</dt><dd>${esc(p.codigo)}</dd></div>
        <div><dt>Categoría</dt><dd>${esc(p.categoria)}</dd></div>
        <div><dt>Talla</dt><dd>${esc(p.talla || 'Sin talla')}</dd></div>
        <div><dt>Precio</dt><dd>${moneda(p.precio)}</dd></div>
        <div><dt>Garantía</dt><dd>${p.garantia ? `${p.garantia} meses` : 'Sin garantía'}</dd></div>
        <div><dt>Existencias</dt><dd>${p.stock} uds.</dd></div>
        <div><dt>Disponibilidad</dt><dd><span class="ficha${p.stock === 0 || p.stock <= 5 ? ' baja' : ''}">${fichaStock(p)}</span></dd></div>
      </dl>
      <div class="modal-acciones">${esAdmin() ? '<button type="button" class="secundario" data-cerrar>Cancelar</button><button type="button" class="primario" id="editar-perfil">Editar producto</button>' : '<button type="button" class="secundario" data-cerrar>Cerrar</button>'}</div>
    </div>`);
    const boton = $('#editar-perfil');
    if (boton) boton.addEventListener('click', () => { d.close(); editar(p); });
  }

  async function guardarStock(id, boton) {
    if (!esAdmin() || ajustando) return;
    const p = estado.productos.find((x) => x.id === id);
    const entrada = $(`[data-stock="${id}"]`);
    const stock = Number(entrada?.value);
    if (!p || !Number.isSafeInteger(stock) || stock < 0 || stock > 999999) {
      return notificar('Las existencias deben ser un entero entre 0 y 999999.', true);
    }
    ajustando = true; boton.disabled = true;
    try {
      await api(`/productos/${p.id}`, 'PUT', {
        codigo: p.codigo, nombre: p.nombre, categoria: p.categoria, talla: p.talla,
        precio: p.precio, stock, version: p.version,
      });
      notificar(`Existencias de ${p.nombre} actualizadas en todas las terminales.`);
      await refrescar();
    } catch (e) {
      notificar(e.message, true);
    } finally {
      ajustando = false;
      if (esAdmin()) inventario();
    }
  }
  function ventas() {
    if (estado.usuario?.rol !== 'empleado') return;
    $('#alcance-ventas').textContent = 'Tus últimas 100 ventas.';
    const q = normal($('#buscar-ventas').value);
    const lista = estado.ventas.filter((v) => normal(`${folio(v.id)} ${v.operador} ${v.metodo} ${fecha(v.fecha)}`).includes(q));
    $('#tabla-ventas').innerHTML = lista.length ? tablaTickets(lista) :
      vacio('ventas', q ? 'No encontramos ese ticket' : 'Aún no hay ventas', q ? 'Busca por folio, operador o forma de pago.' : 'Los tickets aparecerán aquí en cuanto se confirme el primer cobro.');
  }
  function editar(p) {
    if (estado.usuario?.rol !== 'admin') return;
    const usuario = estado.usuario;
    const d = abrirDialogo('INVENTARIO / FICHA', p ? 'Editar producto' : 'Nuevo producto', `<form id="form-producto">
      <div class="campos"><label class="etiqueta-campo entero">Nombre del producto<input name="nombre" class="entrada" required maxlength="90" value="${esc(p?.nombre)}" placeholder="Ej. Café molido"></label>
      <label class="etiqueta-campo">Código<input name="codigo" class="entrada" required maxlength="32" autocomplete="off" value="${esc(p?.codigo)}" placeholder="Ej. AB-003"></label>
      <label class="etiqueta-campo">Categoría<select name="categoria" class="entrada">${estado.categorias.map((c) => `<option ${c === (p?.categoria || estado.categorias[0]) ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
      <label class="etiqueta-campo">Talla<span class="ayuda-mini">Obligatoria en Ropa y Zapatos</span><input name="talla" class="entrada" maxlength="20" value="${esc(p?.talla)}" placeholder="Ej. M, 42 o Única"></label>
      <label class="etiqueta-campo">Moneda del precio<select name="moneda" class="entrada">${(estado.monedas || [{ codigo: 'MXN' }]).map((m) => `<option value="${esc(m.codigo)}" ${m.codigo === 'MXN' ? 'selected' : ''}>${esc(m.codigo)} · ${esc(m.nombre)}</option>`).join('')}</select></label>
      <label class="etiqueta-campo">Precio<span class="ayuda-mini" id="equivalente-precio"></span><input name="precio" class="entrada" inputmode="decimal" required value="${p ? (p.precio / 100).toFixed(2) : ''}" placeholder="0.00"></label>
      <label class="etiqueta-campo">Existencias<input name="stock" class="entrada" type="number" min="0" max="999999" step="1" required value="${p?.stock ?? 0}"></label>
      <label class="etiqueta-campo">Garantía (meses)<span class="ayuda-mini">0 = sin garantía</span><input name="garantia" class="entrada" type="number" min="0" max="120" step="1" value="${p?.garantia ?? 0}"></label></div>
      ${campoFoto}<p class="error-form" id="error-producto" role="alert" hidden></p><div class="modal-acciones"><button type="button" class="secundario" data-cerrar>Cancelar</button>
      <button class="primario" id="guardar-producto">Guardar producto ${icono('ok')}</button></div></form>`);
    const form = $('#form-producto');
    const foto = prepararCampoFoto(form, d, p);
    const talla = form.elements.talla;
    const conTalla = new Set(['Ropa', 'Zapatos']);
    const revisarTalla = () => { talla.required = conTalla.has(form.elements.categoria.value); };
    form.elements.categoria.addEventListener('change', revisarTalla);
    revisarTalla();
    const entradaPrecio = form.elements.precio;
    const selectorMoneda = form.elements.moneda;
    const equivalente = $('#equivalente-precio');
    const revisarPrecio = () => {
      const cent = centavos(entradaPrecio.value);
      const tasa = tasaMoneda(selectorMoneda.value);
      if (Number.isFinite(cent) && tasa > 0) {
        const mxn = Math.round(cent / tasa);
        equivalente.textContent = mxn >= 1 && mxn <= 9999999 ? `≈ ${monedaBase(mxn)} MXN al guardar` : '';
      } else equivalente.textContent = '';
    };
    selectorMoneda.addEventListener('change', () => {
      const anterior = tasaMoneda(form.dataset.monedaAnterior || 'MXN');
      const nueva = tasaMoneda(selectorMoneda.value);
      const cent = centavos(entradaPrecio.value);
      if (Number.isFinite(cent) && anterior > 0 && nueva > 0) {
        entradaPrecio.value = ((cent / 100) * (nueva / anterior)).toFixed(2);
      }
      form.dataset.monedaAnterior = selectorMoneda.value;
      revisarPrecio();
    });
    form.dataset.monedaAnterior = 'MXN';
    entradaPrecio.addEventListener('input', revisarPrecio);
    revisarPrecio();
    form.elements.nombre.focus();
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (d.dataset.ocupado || $('#guardar-producto').disabled) return;
      const valores = Object.fromEntries(new FormData(form));
      const cent = centavos(valores.precio);
      const tasa = tasaMoneda(valores.moneda);
      const precio = Number.isFinite(cent) && tasa > 0 ? Math.round(cent / tasa) : NaN;
      if (!(precio >= 1 && precio <= 9999999)) return errorEn($('#error-producto'), 'Escribe un precio entre $0.01 y $99,999.99 en la moneda elegida, con un máximo de dos decimales.');
      const boton = $('#guardar-producto');
      boton.disabled = true;
      form.querySelector('.campo-foto').disabled = true;
      d.dataset.ocupado = 'si';
      try {
        await api(p ? `/productos/${p.id}` : '/productos', p ? 'PUT' : 'POST', { ...valores, precio, stock: Number(valores.stock), garantia: Number(valores.garantia) || 0, version: p?.version, imagen: foto.valor() });
        if (estado.usuario !== usuario) return;
        d.close();
        notificar(p ? 'Producto actualizado.' : 'Producto agregado al catálogo.');
        await refrescar();
      } catch (err) {
        if (estado.usuario === usuario && form.isConnected) errorEn($('#error-producto'), err.message);
      } finally {
        if (form.isConnected) { boton.disabled = false; form.querySelector('.campo-foto').disabled = false; d.dataset.ocupado = ''; }
      }
    });
  }
  $('#nuevo-producto').addEventListener('click', () => editar(null));
  $('#buscar-inventario').addEventListener('input', inventario);
  $('#inventario-categoria').addEventListener('change', (e) => { categoriaInv = e.target.value; inventario(); });
  $('#stock-bajo').addEventListener('click', () => { soloBajo = !soloBajo; inventario(); });
  $('#vista-tarjetas').addEventListener('click', (e) => {
    const b = e.target.closest('[data-perfil]');
    if (b) perfil(estado.productos.find((p) => p.id === Number(b.dataset.perfil)));
  });
  $('#toggle-vista').addEventListener('click', (e) => {
    const b = e.target.closest('[data-vista-inv]');
    if (b && b.dataset.vistaInv !== vistaInv) { vistaInv = b.dataset.vistaInv; inventario(); }
  });
  $('#tabla-inventario').addEventListener('click', (e) => {
    const bs = e.target.closest('[data-guardar-stock]');
    if (bs) return void guardarStock(Number(bs.dataset.guardarStock), bs);
    const b = e.target.closest('[data-editar]');
    if (b) editar(estado.productos.find((p) => p.id === Number(b.dataset.editar)));
  });
  $('#tabla-inventario').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('[data-stock]')) {
      e.preventDefault();
      const boton = $(`[data-guardar-stock="${e.target.dataset.stock}"]`);
      if (boton) boton.click();
    }
  });
  $('#buscar-ventas').addEventListener('input', ventas);
  $('#tabla-ventas').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-ticket]');
    if (!b) return;
    const usuario = estado.usuario;
    try {
      const v = await api(`/ventas/${b.dataset.ticket}`);
      if (usuario === estado.usuario && estado.vista === 'ventas') mostrarTicket(v, false, (datos) => api(`/ventas/${v.id}`, 'PUT', datos));
    } catch (err) { if (estado.usuario === usuario) notificar(err.message, true); }
  });
  return {
    actualizar() { inventario(); ventas(); },
    limpiar() { soloBajo = false; categoriaInv = 'Todas'; ajustando = false; vistaInv = 'tarjetas'; $('#buscar-inventario').value = ''; $('#buscar-ventas').value = ''; },
  };
}
