import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import sharp from 'sharp';
import { abrirEntorno } from './entorno.js';

test('OC con dos sesiones y SQL Server real', { timeout: 90000 }, async (t) => {
  const oc = await abrirEntorno();
  t.after(() => oc.cerrar());
  async function pedir(ruta, cookie, method = 'GET', body) {
    const headers = { ...(cookie ? { cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) };
    const r = await fetch(`${oc.url}/api${ruta}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
    return { estado: r.status, datos: await r.json().catch(() => null), cookie: r.headers.get('set-cookie')?.split(';')[0] };
  }
  async function sesion(usuario) {
    const r = await pedir('/sesion', null, 'POST', { usuario, clave: oc.claves[usuario] });
    assert.equal(r.estado, 200, r.datos?.error);
    assert.equal(r.datos.rol, usuario);
    assert.equal(r.datos.clave, undefined);
    return r.cookie;
  }
  const admin = await sesion('admin');
  const empleado = await sesion('empleado');
  const ficha = (stock = 6) => ({ codigo: `QA-${randomUUID().slice(0, 12)}`, nombre: 'Artículo de prueba', categoria: 'Comida', precio: 1750, stock });
  async function crear(p) {
    const r = await pedir('/productos', admin, 'POST', p);
    assert.equal(r.estado, 201, r.datos?.error);
    return r.datos.id;
  }
  async function obtener(id) {
    return (await pedir('/productos', empleado)).datos.productos.find((p) => p.id === id);
  }
  const venta = (id, cantidad = 1) => ({ clave: randomUUID(), metodo: 'efectivo', recibido: 5000, lineas: [{ id, cantidad, precio: 1750 }] });
  let id;
  await t.test('requiere sesión y limita los cambios de inventario al administrador', async () => {
    assert.equal((await pedir('/productos')).estado, 401);
    assert.equal((await pedir('/sesion', null, 'POST', { usuario: 'empleado', clave: 'incorrecta' })).estado, 401);
    assert.equal((await pedir('/productos', empleado, 'POST', ficha())).estado, 403);
    assert.equal((await pedir('/productos/1', empleado, 'PUT', ficha())).estado, 403);
  });
  await t.test('solo el administrador habilita cobros; una pausa persiste y permite recuperar un ticket ya confirmado', async (sub) => {
    const configurar = (encendido, cookie = admin) => pedir('/sistema', cookie, 'PUT', { encendido });
    sub.after(() => configurar(true));
    assert.equal((await pedir('/sistema')).estado, 401);
    assert.equal((await pedir('/sistema', null, 'PUT', { encendido: true })).estado, 401);
    assert.equal((await configurar('false')).estado, 400);
    const abierto = await configurar(true);
    assert.equal(abierto.estado, 200, abierto.datos?.error);
    assert.equal(abierto.datos.encendido, true);
    assert.equal((await configurar(false, empleado)).estado, 403);

    const producto = await crear(ficha(3));
    const cobro = venta(producto);
    const confirmado = await pedir('/ventas', empleado, 'POST', cobro);
    assert.equal(confirmado.estado, 201, confirmado.datos?.error);
    const pausa = await configurar(false);
    assert.equal(pausa.datos.encendido, false);
    assert.equal((await configurar(true, empleado)).estado, 403);
    assert.deepEqual((await configurar(false)).datos, pausa.datos);

    const { preparar } = await import('../scripts/preparar.js');
    await preparar();
    assert.deepEqual((await pedir('/sistema', empleado)).datos, pausa.datos);
    const nueva = venta(producto);
    for (const cuenta of [empleado, admin]) {
      const rechazo = await pedir('/ventas', cuenta, 'POST', nueva);
      assert.equal(rechazo.estado, 409);
      assert.match(rechazo.datos.error, /pausa/);
    }
    const reintento = await pedir('/ventas', empleado, 'POST', cobro);
    assert.equal(reintento.datos.id, confirmado.datos.id);
    assert.equal((await obtener(producto)).stock, 2);
    await configurar(true);
    assert.equal((await pedir('/ventas', empleado, 'POST', nueva)).estado, 201);
    assert.equal((await obtener(producto)).stock, 1);
  });
  await t.test('un cambio confirmado avisa a la otra caja sin recargarla', async () => {
    const controlador = new AbortController();
    const s = await fetch(`${oc.url}/api/eventos`, { headers: { cookie: empleado }, signal: AbortSignal.any([controlador.signal, AbortSignal.timeout(12000)]) });
    assert.equal(s.headers.get('content-type'), 'text/event-stream; charset=utf-8');
    const lector = s.body.getReader();
    try {
      id = await crear(ficha());
      let texto = '';
      while (!texto.includes('event: actualizar\ndata: inventario')) {
        const { value, done } = await lector.read();
        assert.ok(!done);
        texto += new TextDecoder().decode(value);
      }
      assert.equal((await obtener(id)).stock, 6);
    } finally {
      controlador.abort();
      await lector.cancel().catch(() => {});
    }
  });
  await t.test('una venta inválida no descuenta ninguna partida', async () => {
    const otro = await crear(ficha(0));
    const v = venta(id, 2);
    assert.equal((await pedir('/ventas', empleado, 'POST', { ...v, lineas: [...v.lineas, { id: otro, cantidad: 1, precio: 1750 }] })).estado, 409);
    assert.equal((await pedir('/ventas', empleado, 'POST', { ...v, lineas: [{ id, cantidad: 1, precio: 1 }] })).estado, 409);
    assert.equal((await pedir('/ventas', empleado, 'POST', { ...v, recibido: 99 })).estado, 400);
    assert.equal((await obtener(id)).stock, 6);
  });
  await t.test('dos envíos del mismo cobro devuelven un solo ticket y un solo descuento', async () => {
    const antes = await obtener(id);
    const v = venta(id, 2);
    const [a, b] = await Promise.all([pedir('/ventas', empleado, 'POST', v), pedir('/ventas', empleado, 'POST', v)]);
    assert.deepEqual([a.estado, b.estado], [201, 201], a.datos?.error || b.datos?.error);
    assert.equal(a.datos.id, b.datos.id);
    assert.equal(a.datos.total, 3500);
    assert.equal(a.datos.cambio, 1500);
    assert.equal((await obtener(id)).stock, 4);
    assert.equal((await pedir('/ventas', empleado, 'POST', { ...v, recibido: 6000 })).estado, 409);
    assert.equal((await pedir(`/productos/${id}`, admin, 'PUT', { ...antes, stock: 90 })).estado, 409);
    const actual = await obtener(id);
    assert.equal((await pedir(`/productos/${id}`, admin, 'PUT', { ...actual, nombre: 'Nombre actualizado', precio: 2000 })).estado, 200);
    const guardado = (await pedir(`/ventas/${a.datos.id}`, admin)).datos;
    assert.equal(guardado.lineas[0].nombre, antes.nombre);
    assert.equal(guardado.lineas[0].precio, 1750);
  });
  await t.test('dos operadores no pueden vender la última unidad dos veces', async () => {
    const ultimo = await crear(ficha(1));
    const respuestas = await Promise.all([admin, empleado].map((c) => pedir('/ventas', c, 'POST', venta(ultimo))));
    assert.deepEqual(respuestas.map((r) => r.estado).sort(), [201, 409]);
    assert.equal((await obtener(ultimo)).stock, 0);
  });
  await t.test('los informes de administrador separan los periodos sin duplicar importes de tickets con varias líneas', async () => {
    for (const ruta of ['/estadisticas', '/historial']) {
      assert.equal((await pedir(ruta)).estado, 401);
      assert.equal((await pedir(ruta, empleado)).estado, 403);
    }
    assert.equal((await pedir('/estadisticas?periodo=otro', admin)).estado, 400);
    assert.equal((await pedir('/historial?desde=2024-01-31&hasta=2024-01-01', admin)).estado, 400);
    const periodos = ['dia', 'semana', 'mes', 'anio'];
    const leer = async () => Promise.all(periodos.map(async (periodo) => {
      const r = await pedir(`/estadisticas?periodo=${periodo}&fecha=2024-01-01`, admin);
      assert.equal(r.estado, 200, r.datos?.error);
      return r.datos;
    }));
    const antes = await leer();
    const uno = await crear(ficha()), dos = await crear(ficha());
    const cobro = venta(uno, 2);
    cobro.lineas.push({ id: dos, cantidad: 1, precio: 1750 });
    cobro.recibido = 6000;
    const diciembre = await pedir('/ventas', empleado, 'POST', { ...venta(uno), metodo: 'tarjeta', recibido: null });
    const enero = await pedir('/ventas', admin, 'POST', cobro);
    assert.equal(diciembre.estado, 201); assert.equal(enero.estado, 201);
    for (const [id, f] of [[diciembre.datos.id, new Date(2023, 11, 31, 23, 59, 59, 999)], [enero.datos.id, new Date(2024, 0, 1)]]) {
      await oc.db.filas('UPDATE oc.Ventas SET fecha = CONVERT(datetime2(3), ?, 126) WHERE id = ?', [f.toISOString().slice(0, 23), id]);
    }
    const despues = await leer();
    despues.forEach((r, i) => {
      for (const [seccion, total, cantidad, pago] of [['actual', 5250, 3, 'efectivo'], ['anterior', 1750, 1, 'tarjeta']]) {
        const p = r[seccion], base = antes[i][seccion];
        assert.equal(p.total - base.total, total); assert.equal(p.unidades - base.unidades, cantidad);
        assert.equal(p.tickets - base.tickets, 1); assert.equal(p[pago] - base[pago], total);
        assert.equal(p.promedio, Math.round(p.total / p.tickets));
      }
    });
    const filtro = `q=OC-${diciembre.datos.id}`;
    assert.equal((await pedir(`/historial?desde=2023-12-31&hasta=2023-12-31&${filtro}`, admin)).datos.ventas[0].id, diciembre.datos.id);
    assert.deepEqual((await pedir(`/historial?desde=2024-01-01&${filtro}`, admin)).datos.ventas, []);
  });
  await t.test('el archivo llega a tickets anteriores a los 100 recientes, sin repetir filas', async () => {
    const producto = await crear(ficha());
    const [lote] = await oc.db.filas(`SET NOCOUNT ON; SET XACT_ABORT ON;
      BEGIN TRANSACTION; DECLARE @ids TABLE (id int PRIMARY KEY);
      INSERT oc.Ventas (usuario_id, fecha, metodo, total, recibido, clave, firma)
      OUTPUT inserted.id INTO @ids SELECT TOP (102) (SELECT id FROM oc.Usuarios WHERE usuario='admin'),
        '1998-09-17T12:00:00', 'efectivo', 1750, 1750, NEWID(), REPLICATE('f',64) FROM sys.all_objects;
      INSERT oc.Detalles (venta_id, producto_id, codigo, nombre, precio, cantidad)
      SELECT i.id, p.id, p.codigo, p.nombre, p.precio, 1 FROM @ids i CROSS JOIN oc.Productos p WHERE p.id = ?;
      COMMIT; SELECT MIN(id) AS primero FROM @ids`, [producto]);
    const vistos = new Set();
    let cursor = '';
    for (let n = 0; n < 5; n++) {
      const pagina = await pedir(`/historial?desde=1998-09-17&hasta=1998-09-17${cursor}`, admin);
      assert.equal(pagina.estado, 200, pagina.datos?.error);
      assert.ok(pagina.datos.ventas.length <= 25);
      for (const v of pagina.datos.ventas) { assert.ok(!vistos.has(v.id)); vistos.add(v.id); }
      if (!pagina.datos.siguiente) break;
      cursor = `&antes=${pagina.datos.siguiente}`;
    }
    assert.ok(vistos.has(lote.primero));
    assert.equal((await pedir(`/ventas/${lote.primero}`, admin)).datos.lineas[0].id, producto);
  });
  await t.test('la ficha guarda una foto válida, la conserva al editar y el archivo no pierde fotos ni tickets', async () => {
    const { archivoCatalogo } = await import('../scripts/catalogo.js');
    const foto = await sharp(randomBytes(900 * 380 * 3), { raw: { width: 900, height: 380, channels: 3 } }).png().toBuffer();
    const p = ficha();
    assert.equal((await pedir('/productos', admin, 'POST', { ...p, imagen: Buffer.from('no es una imagen').toString('base64') })).estado, 400);
    const idFoto = await crear({ ...p, imagen: foto.toString('base64') });
    const item = await obtener(idFoto);
    const ruta = `/productos/${idFoto}/foto`;
    assert.match(item.fotoHash, /^[a-f0-9]{64}$/);
    assert.equal(item.foto, undefined);
    assert.equal((await pedir(ruta)).estado, 401);
    const img = await fetch(`${oc.url}/api${ruta}`, { headers: { cookie: empleado } });
    assert.equal(img.headers.get('content-type'), 'image/jpeg');
    const bytes = Buffer.from(await img.arrayBuffer());
    assert.ok(bytes.length > 8192);
    const meta = await sharp(bytes).metadata();
    assert.equal((await sharp(bytes).raw().toBuffer()).length, meta.width * meta.height * meta.channels);
    assert.equal(meta.width, 768); assert.equal(meta.format, 'jpeg');
    assert.equal((await pedir(`/productos/${idFoto}`, admin, 'PUT', { ...item, nombre: 'Producto fotografiado' })).estado, 200);
    assert.equal((await obtener(idFoto)).fotoHash, item.fotoHash);
    const v = venta(idFoto), ticket = await pedir('/ventas', empleado, 'POST', v);
    assert.equal(ticket.estado, 201);
    await archivoCatalogo(oc.db, 'archivar', [idFoto]);
    assert.equal(await obtener(idFoto), undefined);
    assert.equal((await pedir(ruta, admin)).estado, 404);
    assert.equal((await pedir('/ventas', admin, 'POST', venta(idFoto))).estado, 409);
    assert.equal((await pedir('/ventas', empleado, 'POST', v)).datos.id, ticket.datos.id);
    assert.equal((await pedir(`/ventas/${ticket.datos.id}`, admin)).datos.lineas[0].codigo, item.codigo);
    const reemplazo = await crear(p);
    await assert.rejects(archivoCatalogo(oc.db, 'restaurar', [idFoto]), /en uso/);
    await archivoCatalogo(oc.db, 'archivar', [reemplazo]);
    await archivoCatalogo(oc.db, 'restaurar', [idFoto]);
    const restaurado = await obtener(idFoto);
    assert.equal(restaurado.codigo, item.codigo); assert.equal(restaurado.fotoHash, item.fotoHash); assert.equal(restaurado.stock, 5);
    assert.equal((await pedir(`/productos/${idFoto}`, admin, 'PUT', { ...restaurado, imagen: null })).estado, 200);
    assert.equal((await pedir(ruta, empleado)).estado, 404);
  });
  await t.test('ropa y calzado guardan talla; solo el admin corrige tipos de cambio', async () => {
    const ropa = { ...ficha(), categoria: 'Ropa', nombre: 'Playera' };
    assert.equal((await pedir('/productos', admin, 'POST', ropa)).estado, 400);
    const idRopa = await crear({ ...ropa, talla: 'L' });
    assert.equal((await obtener(idRopa)).talla, 'L');
    const listas = await pedir('/monedas', empleado);
    assert.equal(listas.estado, 200);
    assert.ok(listas.datos.monedas.length > 20);
    assert.equal((await pedir('/monedas', empleado, 'PUT', { codigo: 'USD', tasa: 0.06 })).estado, 403);
    assert.equal((await pedir('/monedas', admin, 'PUT', { codigo: 'MXN', tasa: 2 })).estado, 400);
    const cambio = await pedir('/monedas', admin, 'PUT', { codigo: 'USD', tasa: 0.053 });
    assert.equal(cambio.estado, 200, cambio.datos?.error);
    assert.equal(Number(cambio.datos.tasa), 0.053);
    assert.ok((await pedir('/monedas', empleado)).datos.monedas.some((m) => m.codigo === 'USD' && Number(m.tasa) === 0.053));
    await pedir('/monedas', admin, 'PUT', { codigo: 'USD', tasa: 0.052 });
  });
  await t.test('garantía, datos del ticket y nuevos métodos de pago', async () => {
    const producto = await crear({ ...ficha(), garantia: 12 });
    assert.equal((await obtener(producto)).garantia, 12);
    const cobro = { ...venta(producto), metodo: 'transferencia', recibido: null, cliente: 'Cliente QA', referencia: 'TRF-001', nota: 'Entregar por la tarde' };
    const hecho = await pedir('/ventas', empleado, 'POST', cobro);
    assert.equal(hecho.estado, 201, hecho.datos?.error);
    assert.equal(hecho.datos.cliente, 'Cliente QA');
    assert.equal(hecho.datos.metodo, 'transferencia');
    assert.equal(hecho.datos.recibido, 1750);
    const otro = await pedir('/ventas', admin, 'POST', venta(producto));
    const edicion = await pedir(`/ventas/${otro.datos.id}`, empleado, 'PUT', { cliente: 'X', referencia: null, nota: null });
    assert.equal(edicion.estado, 404); // El empleado no edita tickets ajenos.
    const propio = await pedir(`/ventas/${hecho.datos.id}`, empleado, 'PUT', { cliente: 'Cliente QA Editado', referencia: 'TRF-002', nota: '' });
    assert.equal(propio.estado, 200, propio.datos?.error);
    assert.equal(propio.datos.cliente, 'Cliente QA Editado');
    assert.equal(propio.datos.nota, null);
    assert.equal((await pedir('/ventas', empleado, 'POST', { ...venta(producto), metodo: 'otro', recibido: 100 })).estado, 400);
  });
  await t.test('el empleado no puede listar ni abrir un ticket de otro operador', async () => {
    const producto = await crear(ficha());
    const a = await pedir('/ventas', admin, 'POST', { ...venta(producto), metodo: 'tarjeta', recibido: null });
    assert.equal(a.estado, 201, a.datos?.error);
    assert.equal(a.datos.recibido, 1750);
    assert.equal(a.datos.cambio, 0);
    assert.equal((await pedir(`/ventas/${a.datos.id}`, empleado)).estado, 404);
    assert.ok((await pedir('/ventas', empleado)).datos.every((v) => v.operador === 'empleado'));
    assert.ok((await pedir('/ventas', admin)).datos.some((v) => v.id === a.datos.id));
    assert.equal((await pedir('/sesion', empleado, 'DELETE')).estado, 204);
    assert.equal((await pedir('/productos', empleado)).estado, 401);
  });
});
