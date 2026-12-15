const camposProducto = `id, codigo, nombre, categoria, talla, garantia, precio, stock, icono, foto_hash AS fotoHash,
    CONVERT(varchar(16), CAST(version AS binary(8)), 2) AS version`;
const camposMoneda = `codigo, nombre, simbolo, CONVERT(varchar(30), tasa, 128) AS tasa,
    CONVERT(varchar(23), actualizado, 126) + 'Z' AS actualizado`;
const camposVenta = `v.id, CONVERT(varchar(23), v.fecha, 126) + 'Z' AS fecha,
    u.usuario AS operador, v.metodo, v.total, v.recibido, v.recibido - v.total AS cambio,
    v.cliente, v.referencia, v.nota,
    (SELECT SUM(d.cantidad) FROM oc.Detalles d WHERE d.venta_id = v.id) AS unidades`;

export function repositorio(db) {
  const { filas } = db;
  return {
    async credencial(usuario) {
      return (await filas('SELECT id, usuario, nombre, rol, clave FROM oc.Usuarios WHERE usuario = ?', [usuario]))[0];
    },
    async crearSesion(token, id, segundos) {
      await filas(`SET NOCOUNT ON;
        DELETE FROM oc.Sesiones WHERE vence <= SYSUTCDATETIME();
        INSERT oc.Sesiones (token, usuario_id, vence) VALUES (?, ?, DATEADD(second, ?, SYSUTCDATETIME()));`,
      [token, id, segundos]);
    },
    async sesion(token) {
      return (await filas(`SELECT u.id, u.usuario, u.nombre, u.rol,
        DATEDIFF(second, SYSUTCDATETIME(), s.vence) AS segundos
        FROM oc.Sesiones s JOIN oc.Usuarios u ON u.id = s.usuario_id
        WHERE s.token = ? AND s.vence > SYSUTCDATETIME()`, [token]))[0];
    },
    cerrarSesion: (token) => filas('DELETE FROM oc.Sesiones WHERE token = ?', [token]),
    async sistema() {
      const [estado] = await filas(`SELECT encendido, CONVERT(varchar(23), actualizado, 126) + 'Z' AS actualizado
        FROM oc.Sistema WHERE id = 1`);
      if (!estado) throw new Error('Falta el estado del sistema. Ejecuta npm run preparar.');
      return estado;
    },
    async cambiarSistema(encendido) {
      return (await filas(`UPDATE oc.Sistema SET encendido = ?, actualizado = SYSUTCDATETIME()
        OUTPUT inserted.encendido, CONVERT(varchar(23), inserted.actualizado, 126) + 'Z' AS actualizado
        WHERE id = 1 AND encendido <> ?`, [Number(encendido), Number(encendido)]))[0];
    },
    productos: () => filas(`SELECT ${camposProducto} FROM oc.Productos WHERE archivado = 0 ORDER BY id`),
    async foto(id) {
      return (await filas('SELECT foto, foto_hash AS hash FROM oc.Productos WHERE id = ? AND archivado = 0 AND foto_hash IS NOT NULL', [id]))[0];
    },
    async guardarProducto(p, id) {
      const foto = p.imagen;
      const llevarFoto = foto !== undefined;
      const binarios = llevarFoto ? [foto?.bytes ?? null, foto?.hash ?? null] : [];
      if (!id) {
        return (await filas(`INSERT oc.Productos(codigo, nombre, categoria, talla, garantia, precio, stock, icono${llevarFoto ? ', foto, foto_hash' : ''})
          OUTPUT inserted.id VALUES (?, ?, ?, ?, ?, ?, ?, ?${llevarFoto ? ', CONVERT(varbinary(max), ?), ?' : ''})`,
        [p.codigo, p.nombre, p.categoria, p.talla, p.garantia, p.precio, p.stock, p.icono, ...binarios]))[0];
      }
      return (await filas(`UPDATE oc.Productos SET codigo = ?, nombre = ?, categoria = ?, talla = ?, garantia = ?, precio = ?, stock = ?
        ${llevarFoto ? ', foto = CONVERT(varbinary(max), ?), foto_hash = ?' : ''}
        OUTPUT inserted.id WHERE id = ? AND archivado = 0 AND version = CONVERT(binary(8), ?, 2)`,
      [p.codigo, p.nombre, p.categoria, p.talla, p.garantia, p.precio, p.stock, ...binarios, id, p.version]))[0];
    },
    monedas: () => filas(`SELECT ${camposMoneda} FROM oc.Monedas ORDER BY codigo`),
    async cambiarTasa(codigo, tasa) {
      return (await filas(`UPDATE oc.Monedas SET tasa = ?, actualizado = SYSUTCDATETIME()
        OUTPUT inserted.codigo, inserted.tasa, CONVERT(varchar(23), inserted.actualizado, 126) + 'Z' AS actualizado
        WHERE codigo = ?`, [tasa, codigo]))[0];
    },
    async registrarVenta(usuario, v) {
      return (await filas('EXEC oc.RegistrarVenta ?, ?, ?, ?, ?, ?, ?, ?, ?',
        [usuario, v.clave, v.firma, v.metodo, v.recibido, JSON.stringify(v.lineas), v.cliente, v.referencia, v.nota]))[0];
    },
    async editarTicket(id, datos) {
      return (await filas(`UPDATE oc.Ventas SET cliente = ?, referencia = ?, nota = ?
        OUTPUT inserted.id, inserted.cliente, inserted.referencia, inserted.nota
        WHERE id = ?`, [datos.cliente, datos.referencia, datos.nota, id]))[0];
    },
    ventas(usuario) {
      const propia = usuario.rol !== 'admin';
      return filas(`SELECT TOP (100) ${camposVenta} FROM oc.Ventas v
        JOIN oc.Usuarios u ON u.id = v.usuario_id
        ${propia ? 'WHERE v.usuario_id = ?' : ''} ORDER BY v.id DESC`, propia ? [usuario.id] : []);
    },
    resumen(limites) {
      return filas(`DECLARE @previo datetime2(3) = CONVERT(datetime2(3), ?, 126),
        @inicio datetime2(3) = CONVERT(datetime2(3), ?, 126), @fin datetime2(3) = CONVERT(datetime2(3), ?, 126);
        SELECT CASE WHEN v.fecha < @inicio THEN 'anterior' ELSE 'actual' END AS periodo, v.metodo,
          COUNT_BIG(*) AS tickets, SUM(CONVERT(bigint, v.total)) AS total, SUM(d.unidades) AS unidades
        FROM oc.Ventas v OUTER APPLY (SELECT SUM(CONVERT(bigint, cantidad)) AS unidades FROM oc.Detalles WHERE venta_id = v.id) d
        WHERE v.fecha >= @previo AND v.fecha < @fin
        GROUP BY CASE WHEN v.fecha < @inicio THEN 'anterior' ELSE 'actual' END, v.metodo`, limites);
    },
    historial({ desde, fin, q, antes }) {
      const filtros = [], parametros = [];
      if (desde) { filtros.push('v.fecha >= CONVERT(datetime2(3), ?, 126)'); parametros.push(desde); }
      if (fin) { filtros.push('v.fecha < CONVERT(datetime2(3), ?, 126)'); parametros.push(fin); }
      if (antes) { filtros.push('v.id < ?'); parametros.push(antes); }
      if (q) {
        const numero = /^(?:OC-)?(\d{1,10})$/i.exec(q);
        if (numero) { filtros.push('v.id = ?'); parametros.push(Number(numero[1]) <= 2147483647 ? Number(numero[1]) : 0); }
        else { filtros.push('(CHARINDEX(?, u.usuario) > 0 OR CHARINDEX(?, v.metodo) > 0)'); parametros.push(q, q); }
      }
      return filas(`SELECT TOP (26) ${camposVenta} FROM oc.Ventas v JOIN oc.Usuarios u ON u.id = v.usuario_id
        ${filtros.length ? 'WHERE ' + filtros.join(' AND ') : ''} ORDER BY v.id DESC`, parametros);
    },
    async ticket(id, usuario) {
      const propia = usuario.rol !== 'admin';
      const venta = (await filas(`SELECT ${camposVenta} FROM oc.Ventas v
        JOIN oc.Usuarios u ON u.id = v.usuario_id WHERE v.id = ? ${propia ? 'AND v.usuario_id = ?' : ''}`,
      propia ? [id, usuario.id] : [id]))[0];
      if (!venta) return null;
      venta.lineas = await filas(`SELECT d.producto_id AS id, d.codigo, d.nombre, d.precio, d.cantidad, p.talla, p.garantia
        FROM oc.Detalles d LEFT JOIN oc.Productos p ON p.id = d.producto_id
        WHERE d.venta_id = ? ORDER BY d.producto_id`, [id]);
      return venta;
    },
  };
}
