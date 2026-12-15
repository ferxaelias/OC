import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { ErrorOC } from './reglas.js';

const derivar = promisify(scrypt);
const ficticia = '0'.repeat(32) + ':' + '0'.repeat(128);
export const duracion = 8 * 60 * 60;
export const huella = (token) => createHash('sha256').update(token).digest('hex');
export const perfil = ({ id, usuario, nombre, rol }) => ({ id, usuario, nombre, rol });

export async function proteger(clave) {
  const sal = randomBytes(16).toString('hex');
  return `${sal}:${(await derivar(clave, sal, 64)).toString('hex')}`;
}

export async function iniciarSesion(repo, datos) {
  const { usuario, clave } = datos || {};
  if (typeof usuario !== 'string' || usuario.length > 30 || typeof clave !== 'string' || !clave || clave.length > 256) {
    throw new ErrorOC(401, 'Usuario o contraseña incorrectos.');
  }
  const cuenta = await repo.credencial(usuario.trim().toLowerCase());
  const [sal, guardada] = (cuenta?.clave || ficticia).split(':');
  const coincide = timingSafeEqual(await derivar(clave, sal, 64), Buffer.from(guardada, 'hex'));
  if (!cuenta || !coincide) throw new ErrorOC(401, 'Usuario o contraseña incorrectos.');
  const token = randomBytes(32).toString('hex');
  await repo.crearSesion(huella(token), cuenta.id, duracion);
  return { token, perfil: perfil(cuenta) };
}
