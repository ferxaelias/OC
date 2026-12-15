import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { config, raiz } from '../config.js';
import { conectar } from '../datos/conexion.js';
import { proteger } from '../negocio/acceso.js';

async function clavesIniciales() {
  await mkdir(path.dirname(config.archivoAccesos), { recursive: true, mode: 0o700 });
  const nueva = () => randomBytes(12).toString('base64url');
  try {
    await writeFile(config.archivoAccesos,
      `OC | Accesos iniciales de ${config.base}\nGuarda estas claves en un gestor privado.\n\nadmin: ${nueva()}\nempleado: ${nueva()}\n`,
      { flag: 'wx', mode: 0o600 });
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
  }
  const contenido = await readFile(config.archivoAccesos, 'utf8');
  return Object.fromEntries([...contenido.matchAll(/^(admin|empleado): (\S+)$/gm)].map((m) => [m[1], m[2]]));
}

export async function preparar() {
  const master = await conectar('master');
  try {
    const [estado] = await master.filas('SELECT DB_ID(?) AS id', [config.base]);
    // La configuración valida el identificador antes de interpolarlo.
    if (estado.id === null) await master.filas(`CREATE DATABASE [${config.base}]`);
  } finally {
    await master.cerrar();
  }
  const db = await conectar();
  try {
    const sql = await readFile(path.join(raiz, 'base-datos', 'esquema.sql'), 'utf8');
    for (const lote of sql.split(/^\s*GO\s*$/gmi).filter((s) => s.trim())) await db.filas(lote);
    const cuentas = await db.filas('SELECT usuario FROM oc.Usuarios');
    const faltan = ['admin', 'empleado'].filter((u) => !cuentas.some((c) => c.usuario === u));
    if (faltan.length) {
      const claves = await clavesIniciales();
      for (const usuario of faltan) {
        if (!claves[usuario]) throw new Error(`Falta la entrada de ${usuario} en ${config.archivoAccesos}.`);
        await db.filas('INSERT oc.Usuarios (usuario, nombre, rol, clave) VALUES (?, ?, ?, ?)',
          [usuario, usuario === 'admin' ? 'Administrador' : 'Empleado', usuario, await proteger(claves[usuario])]);
      }
    }
  } finally {
    await db.cerrar();
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  preparar().then(() => {
    console.log(`OC listo en ${config.instancia} / ${config.base}.\nArchivo de accesos iniciales: ${config.archivoAccesos}`);
  }).catch((e) => { console.error(`No se pudo preparar SQL Server: ${e.message}`); process.exitCode = 1; });
}
