import { readFile } from 'node:fs/promises';

export async function abrirEntorno() {
  // Las pruebas escriben solamente en esta base, nunca en el catálogo de trabajo.
  process.env.OC_SQL_BASE = 'OC_PuntoDeVenta_Pruebas';
  process.env.OC_COOKIE_SEGURA = 'no';
  const { config } = await import('../config.js');
  if (config.base !== 'OC_PuntoDeVenta_Pruebas') throw new Error('Se requiere la base aislada de pruebas.');
  const { preparar } = await import('../scripts/preparar.js');
  const { conectar } = await import('../datos/conexion.js');
  const { crearApp } = await import('../api/app.js');
  await preparar();
  const texto = await readFile(config.archivoAccesos, 'utf8');
  const claves = Object.fromEntries([...texto.matchAll(/^(admin|empleado): (\S+)$/gm)].map((m) => [m[1], m[2]]));
  const db = await conectar();
  const api = crearApp(db);
  const servidor = await new Promise((resolve, reject) => {
    const s = api.app.listen(0, '127.0.0.1', (e) => e ? reject(e) : resolve(s));
  });
  const url = `http://127.0.0.1:${servidor.address().port}`;
  return {
    url, claves, db,
    async cerrar() {
      api.cerrar();
      await new Promise((r) => servidor.close(r));
      await db.cerrar();
    },
  };
}
