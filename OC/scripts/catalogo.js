import { pathToFileURL } from 'node:url';
import { conectar } from '../datos/conexion.js';

export async function archivoCatalogo(db, accion, ids = []) {
  if (accion === 'listar') return db.filas(`SELECT id, COALESCE(codigo_archivado, codigo) AS codigo, nombre, stock
    FROM oc.Productos WHERE archivado = 1 ORDER BY id`);
  if (!['archivar', 'restaurar'].includes(accion) || !ids.length || ids.length > 200 ||
      ids.some((id) => !Number.isInteger(id) || id < 1 || id > 2147483647)) {
    throw new Error('Usa listar, archivar ID… o restaurar ID… (hasta 200 identificadores).');
  }
  // El prefijo reservado libera el código de venta sin perder el original ni tocar las claves de los tickets.
  const archivar = accion === 'archivar';
  const cambio = archivar ? "codigo_archivado = codigo, codigo = CONCAT('~ARCH-', id), archivado = 1" :
    'codigo = COALESCE(codigo_archivado, codigo), codigo_archivado = NULL, archivado = 0';
  try {
    return await db.filas(`UPDATE oc.Productos SET ${cambio}
      OUTPUT inserted.id, COALESCE(inserted.codigo_archivado, inserted.codigo) AS codigo
      WHERE archivado = ? AND id IN (${ids.map(() => '?').join(',')})`, [archivar ? 0 : 1, ...ids]);
  } catch (e) {
    if ([2601, 2627].includes(e.code)) throw new Error('Un código ya está en uso. No se aplicó el cambio.');
    throw e;
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  let db;
  try {
    db = await conectar();
    console.table(await archivoCatalogo(db, process.argv[2] || 'listar', process.argv.slice(3).map(Number)));
  } catch (e) { console.error(e.message); process.exitCode = 1; }
  finally { if (db) await db.cerrar(); }
}
