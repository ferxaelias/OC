import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { ErrorOC } from './reglas.js';

const maximo = 2 * 1024 * 1024;
const png = Buffer.from('89504e470d0a1a0a', 'hex');
export async function prepararFoto(texto) {
  if (texto === undefined || texto === null) return texto;
  if (typeof texto !== 'string' || !texto || texto.length > Math.ceil(maximo / 3) * 4 ||
      texto.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(texto)) throw new ErrorOC(400, 'La foto no es válida o supera 2 MB.');
  const datos = Buffer.from(texto, 'base64');
  const reconocida = datos.subarray(0, 8).equals(png) || datos.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ||
    (datos.toString('ascii', 0, 4) === 'RIFF' && datos.toString('ascii', 8, 12) === 'WEBP');
  if (!reconocida || datos.length > maximo) throw new ErrorOC(400, 'Selecciona una foto JPG, PNG o WebP válida.');
  try {
    const imagen = sharp(datos, { limitInputPixels: 24000000, failOn: 'warning' });
    const meta = await imagen.metadata();
    if (meta.pages > 1) throw new Error('Imagen animada');
    const bytes = await imagen.rotate().resize({ width: 768, height: 768, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' }).jpeg({ quality: 82 }).toBuffer();
    return { bytes, hash: createHash('sha256').update(bytes).digest('hex') };
  } catch {
    throw new ErrorOC(400, 'No se pudo leer la foto. Usa una imagen fija JPG, PNG o WebP.');
  }
}
