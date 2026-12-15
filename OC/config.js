import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const raiz = path.dirname(fileURLToPath(import.meta.url));
const entorno = path.join(raiz, '.env');
if (existsSync(entorno)) process.loadEnvFile(entorno);

const base = process.env.OC_SQL_BASE || 'OC_PuntoDeVenta';
if (!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(base)) throw new Error('OC_SQL_BASE no es válido.');

export const config = {
  base,
  instancia: process.env.OC_SQL_SERVIDOR || '.\\SQLEXPRESS',
  driver: process.env.OC_SQL_DRIVER || 'ODBC Driver 18 for SQL Server',
  confiarCertificado: (process.env.OC_SQL_CONFIAR_CERTIFICADO || 'si') === 'si',
  host: process.env.OC_HOST || '127.0.0.1',
  puerto: Number(process.env.OC_PUERTO || 3100),
  cookieSegura: process.env.OC_COOKIE_SEGURA === 'si',
  archivoAccesos: path.join(process.env.LOCALAPPDATA || path.join(homedir(), '.local', 'share'),
    'OC-PuntoDeVenta', `accesos-${base}.txt`),
};
