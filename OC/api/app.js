import path from 'node:path';
import express from 'express';
import { config, raiz } from '../config.js';
import { repositorio } from '../datos/repositorio.js';
import { duracion, huella, iniciarSesion, perfil } from '../negocio/acceso.js';
import { informes } from '../negocio/informes.js';
import { categorias, ErrorOC, identificador } from '../negocio/reglas.js';
import { tienda } from '../negocio/tienda.js';
import { canalEnVivo } from './eventos.js';

const cookie = { httpOnly: true, secure: config.cookieSegura, sameSite: 'strict', path: '/' };
function leerToken(req) {
  const valor = /(?:^|;\s*)oc_sesion=([0-9a-f]{64})(?=;|$)/.exec(req.headers.cookie || '')?.[1];
  return valor ? huella(valor) : null;
}

export function crearApp(db) {
  const repo = repositorio(db);
  const canal = canalEnVivo();
  const negocio = tienda(repo, canal.avisar);
  const reportes = informes(repo);
  const intentos = new Map();
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' blob: data:; media-src 'self' blob: mediastream:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });
    next();
  });
  const api = express.Router();
  app.use('/api', api);
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!['GET', 'HEAD'].includes(req.method)) {
      const origen = req.get('origin');
      const sitio = req.get('sec-fetch-site');
      if (sitio === 'cross-site' || (origen && sitio !== 'same-origin' && URL.parse(origen)?.host !== req.get('host'))) {
        throw new ErrorOC(403, 'Origen no permitido.');
      }
      if (['POST', 'PUT'].includes(req.method) && !req.is('application/json')) throw new ErrorOC(415, 'Se requiere JSON.');
    }
    next();
  });
  const json = express.json({ limit: '48kb' });
  const ficha = [(req, _res, next) => {
    if (req.cuenta.rol !== 'admin') throw new ErrorOC(403, 'Solo el administrador puede modificar el inventario.');
    next();
  }, express.json({ limit: '3mb' })];
  api.get('/estado', (_req, res) => res.json({ aplicacion: 'oc-punto-de-venta' }));
  api.post('/sesion', json, async (req, res) => {
    const ahora = Date.now();
    for (const [llave, dato] of intentos) if (dato.vence <= ahora) intentos.delete(llave);
    const usuario = typeof req.body?.usuario === 'string' ? req.body.usuario.trim().toLowerCase() : '';
    const llave = `${req.ip}:${['admin', 'empleado'].includes(usuario) ? usuario : '?'}`;
    const contador = intentos.get(llave) || { n: 0, vence: ahora + 5 * 60000 };
    if (contador.n >= 12) throw new ErrorOC(429, 'Demasiados intentos. Espera cinco minutos.');
    contador.n++;
    intentos.set(llave, contador);
    const sesion = await iniciarSesion(repo, req.body);
    intentos.delete(llave);
    const previa = leerToken(req);
    if (previa) { await repo.cerrarSesion(previa); canal.revocar(previa); }
    res.cookie('oc_sesion', sesion.token, { ...cookie, maxAge: duracion * 1000 }).json(sesion.perfil);
  });
  api.use(async (req, _res, next) => {
    req.token = leerToken(req);
    req.cuenta = req.token && await repo.sesion(req.token);
    if (!req.cuenta) throw new ErrorOC(401, 'Inicia sesión para continuar.');
    next();
  });
  api.get('/sesion', (req, res) => res.json(perfil(req.cuenta)));
  api.delete('/sesion', async (req, res) => {
    await repo.cerrarSesion(req.token);
    canal.revocar(req.token);
    res.clearCookie('oc_sesion', cookie).sendStatus(204);
  });
  api.get('/eventos', canal.conectar);
  api.get('/sistema', async (_req, res) => res.json(await negocio.sistema()));
  api.put('/sistema', json, async (req, res) => res.json(await negocio.cambiarSistema(req.cuenta, req.body)));
  api.get('/productos', async (_req, res) => res.json({ categorias: Object.keys(categorias), productos: await negocio.productos() }));
  api.get('/productos/:id/foto', async (req, res) => {
    const imagen = await negocio.foto(identificador(req.params.id));
    if (req.query.v === imagen.hash) res.set('Cache-Control', 'private, max-age=86400');
    res.set('ETag', `"${imagen.hash}"`).type('image/jpeg').send(imagen.foto);
  });
  api.post('/productos', ficha, async (req, res) => res.status(201).json(await negocio.guardarProducto(req.cuenta, req.body)));
  api.put('/productos/:id', ficha, async (req, res) => res.json(await negocio.guardarProducto(req.cuenta, req.body, identificador(req.params.id))));
  api.get('/monedas', async (_req, res) => res.json({ monedas: await negocio.monedas() }));
  api.put('/monedas', json, async (req, res) => res.json(await negocio.cambiarTasa(req.cuenta, req.body)));
  api.get('/ventas', async (req, res) => res.json(await negocio.ventas(req.cuenta)));
  api.get('/estadisticas', async (req, res) => res.json(await reportes.estadisticas(req.cuenta, req.query)));
  api.get('/historial', async (req, res) => res.json(await reportes.historial(req.cuenta, req.query)));
  api.get('/ventas/:id', async (req, res) => res.json(await negocio.ticket(identificador(req.params.id), req.cuenta)));
  api.put('/ventas/:id', json, async (req, res) => res.json(await negocio.editarTicket(req.cuenta, identificador(req.params.id), req.body)));
  api.post('/ventas', json, async (req, res) => res.status(201).json(await negocio.vender(req.cuenta, req.body)));
  api.use(() => { throw new ErrorOC(404, 'Ruta no encontrada.'); });

  const fuentes = {
    'manrope.woff2': '@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2',
    'plex-mono.woff2': '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2',
  };
  for (const [nombre, archivo] of Object.entries(fuentes)) {
    app.get(`/fuentes/${nombre}`, (_req, res) => res.sendFile(path.join(raiz, 'node_modules', archivo)));
  }
  app.use(express.static(path.join(raiz, 'presentacion'), { index: 'index.html' }));
  app.use((e, _req, res, next) => {
    if (res.headersSent) return next(e);
    if (e instanceof ErrorOC) return res.status(e.estado).json({ error: e.message });
    if (e.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON no válido.' });
    if (e.type === 'entity.too.large') return res.status(413).json({ error: 'Petición demasiado grande.' });
    console.error('OC:', e.message);
    res.status(500).json({ error: 'No se pudo completar la operación. Comprueba la conexión con SQL Server.' });
  });
  return { app, cerrar: canal.cerrar };
}
