import { execFile } from 'node:child_process';
import { config } from './config.js';
import { crearApp } from './api/app.js';
import { conectar } from './datos/conexion.js';

const abrir = process.argv.includes('--abrir') && process.platform === 'win32';
const urlLocal = (puerto) => `http://${config.host === '0.0.0.0' ? '127.0.0.1' : config.host}:${puerto}`;
function abrirNavegador(url) {
  execFile('rundll32.exe', ['url.dll,FileProtocolHandler', url], () => {});
}

let db;
try {
  db = await conectar();
  const [instalado] = await db.filas(`SELECT id FROM oc.Sistema WHERE id = 1 AND EXISTS (SELECT 1 FROM oc.Usuarios)
    AND COL_LENGTH(N'oc.Productos', 'foto_hash') IS NOT NULL AND COL_LENGTH(N'oc.Productos', 'codigo_archivado') IS NOT NULL`);
  if (!instalado) throw new Error('Falta la configuración inicial del punto de venta.');
  const api = crearApp(db);
  const servidor = api.app.listen(config.puerto, config.host, async (error) => {
    if (error) {
      api.cerrar();
      await db.cerrar();
      const url = urlLocal(config.puerto);
      if (abrir && error.code === 'EADDRINUSE') {
        const existente = await fetch(`${url}/api/estado`, { signal: AbortSignal.timeout(2000) })
          .then((r) => r.json()).catch(() => null);
        if (existente?.aplicacion === 'oc-punto-de-venta') {
          console.log(`OC ya está funcionando en ${url}.`);
          abrirNavegador(url);
          return;
        }
      }
      console.error(`No se pudo abrir el puerto ${config.puerto}: ${error.message}`);
      process.exitCode = 1;
      return;
    }
    const url = urlLocal(servidor.address().port);
    console.log(`OC | ${url} | SQL Server: ${config.instancia} / ${config.base}`);
    if (abrir) abrirNavegador(url);
  });
  function detener() {
    api.cerrar();
    servidor.close(() => db.cerrar());
  }
  process.once('SIGINT', detener);
  process.once('SIGTERM', detener);
} catch (e) {
  console.error(`No se pudo iniciar OC: ${e.message}\nRevisa SQL Server y ejecuta npm run preparar.`);
  if (db) await db.cerrar();
  process.exitCode = 1;
}
