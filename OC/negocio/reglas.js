import { createHash } from 'node:crypto';

export class ErrorOC extends Error {
  constructor(estado, mensaje) {
    super(mensaje);
    this.estado = estado;
  }
}

export const categorias = Object.freeze({
  Comida: 'galletas', Ropa: 'camisa', Zapatos: 'zapato', Accesorios: 'reloj',
});
export const conTalla = Object.freeze(new Set(['Ropa', 'Zapatos']));
const entero = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max;
const invalido = (mensaje) => { throw new ErrorOC(400, mensaje); };

export function identificador(texto) {
  const id = Number(texto);
  if (!entero(id, 1, 2147483647)) invalido('Identificador no válido.');
  return id;
}

export function validarProducto(datos, edicion = false) {
  const { codigo, nombre, categoria, precio, stock, version } = datos || {};
  let { talla, garantia } = datos || {};
  if (garantia === undefined || garantia === null || garantia === '') garantia = 0;
  if (typeof talla !== 'string' && talla !== undefined && talla !== null) invalido('La talla no es válida.');
  if (!Number.isSafeInteger(garantia) && !(typeof garantia === 'string' && /^\d+$/.test(garantia.trim()))) invalido('La garantía debe ser un número de meses.');
  garantia = Number(garantia);
  if (typeof codigo !== 'string' || !/^[A-Z0-9][A-Z0-9._-]{0,31}$/i.test(codigo.trim())) {
    invalido('El código debe tener entre 1 y 32 letras, números, puntos o guiones.');
  }
  if (typeof nombre !== 'string' || !nombre.trim() || nombre.trim().length > 90) invalido('Escribe un nombre de hasta 90 caracteres.');
  if (typeof categoria !== 'string' || !Object.hasOwn(categorias, categoria)) invalido('Selecciona una categoría válida.');
  talla = typeof talla === 'string' ? talla.trim() : '';
  if (talla.length > 20) invalido('La talla admite hasta 20 caracteres.');
  if (conTalla.has(categoria) && !talla) invalido('Indica la talla del producto.');
  if (!conTalla.has(categoria)) talla = '';
  if (!entero(precio, 1, 9999999)) invalido('El precio debe estar entre $0.01 y $99,999.99.');
  if (!entero(stock, 0, 999999)) invalido('Las existencias deben ser un entero entre 0 y 999999.');
  if (!entero(garantia, 0, 120)) invalido('La garantía debe estar entre 0 y 120 meses.');
  if (edicion && (typeof version !== 'string' || !/^[a-f0-9]{16}$/i.test(version))) invalido('Falta la versión del producto.');
  return { codigo: codigo.trim().toUpperCase(), nombre: nombre.trim(), categoria, precio, stock, version, talla, garantia, icono: categorias[categoria] };
}

const textoOpcional = (valor, max) => {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== 'string') invalido('Los datos del ticket no son válidos.');
  const limpio = valor.trim();
  if (limpio.length > max) invalido('Los datos del ticket superan el largo permitido.');
  return limpio || null;
};

export function validarTicket(datos) {
  return {
    cliente: textoOpcional(datos?.cliente, 90),
    referencia: textoOpcional(datos?.referencia, 80),
    nota: textoOpcional(datos?.nota, 160),
  };
}

export function validarVenta(datos) {
  const { clave, metodo, recibido, lineas } = datos || {};
  const extra = validarTicket(datos);
  if (typeof clave !== 'string' || !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(clave)) {
    invalido('Falta el identificador de operación.');
  }
  if (!['efectivo', 'tarjeta', 'transferencia', 'otro'].includes(metodo)) invalido('Forma de pago no válida.');
  if (metodo === 'efectivo' && !entero(recibido, 1, 2000000000)) invalido('Indica el efectivo recibido.');
  if (metodo !== 'efectivo' && recibido !== undefined && recibido !== null) invalido('Solo el pago en efectivo registra monto recibido.');
  if (!Array.isArray(lineas) || lineas.length < 1 || lineas.length > 100) invalido('El ticket debe tener entre 1 y 100 productos distintos.');
  const ids = new Set();
  const items = lineas.map((l) => {
    if (!l || !entero(l.id, 1, 2147483647) || !entero(l.cantidad, 1, 999) || !entero(l.precio, 1, 9999999) || ids.has(l.id)) {
      invalido('Hay un producto, precio o cantidad no válido en el ticket.');
    }
    ids.add(l.id);
    return { id: l.id, cantidad: l.cantidad, precio: l.precio };
  }).sort((a, b) => a.id - b.id);
  const pago = metodo === 'efectivo' ? recibido : null;
  const firma = createHash('sha256').update(JSON.stringify([metodo, pago, items, extra.cliente, extra.referencia, extra.nota])).digest('hex');
  return { clave, firma, metodo, recibido: pago, lineas: items, ...extra };
}
