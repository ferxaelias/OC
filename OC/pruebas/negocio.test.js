import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { periodoVentas } from '../negocio/informes.js';
import { validarProducto, validarVenta } from '../negocio/reglas.js';
import { centavos } from '../presentacion/js/comun.js';

test('los periodos usan medianoche local, semanas de lunes a domingo y meses de calendario', () => {
  const semana = periodoVentas('semana', '2025-01-01');
  assert.deepEqual(semana.actual, { desde: '2024-12-30', hasta: '2025-01-05' });
  assert.deepEqual(semana.anterior, { desde: '2024-12-23', hasta: '2024-12-29' });
  assert.equal(semana.limites[1], new Date(2024, 11, 30).toISOString().slice(0, 23));
  assert.deepEqual(periodoVentas('mes', '2024-03-31').anterior, { desde: '2024-02-01', hasta: '2024-02-29' });
  assert.deepEqual(periodoVentas('anio', '2024-02-29').anterior, { desde: '2023-01-01', hasta: '2023-12-31' });
  assert.deepEqual(periodoVentas('dia', undefined, new Date(2024, 1, 29, 23, 59)).actual, { desde: '2024-02-29', hasta: '2024-02-29' });
  assert.throws(() => periodoVentas('dia', '2025-02-29'), { estado: 400 });
});

test('la caja interpreta centavos exactos y no redondea entradas inválidas', () => {
  assert.equal(centavos('19.90'), 1990);
  assert.equal(centavos('0,05'), 5);
  assert.equal(centavos('8'), 800);
  for (const v of ['0.001', '-2', '', '1e3', '2,3.4']) assert.ok(Number.isNaN(centavos(v)));
});

test('la firma de reintento depende del contenido, no del orden de los productos', () => {
  const base = { clave: randomUUID(), metodo: 'efectivo', recibido: 5000,
    lineas: [{ id: 2, cantidad: 1, precio: 123 }, { id: 1, cantidad: 3, precio: 1000 }] };
  assert.equal(validarVenta(base).firma, validarVenta({ ...base, lineas: [...base.lineas].reverse() }).firma);
  assert.notEqual(validarVenta(base).firma, validarVenta({ ...base, recibido: 6000 }).firma);
  assert.throws(() => validarVenta({ ...base, lineas: [base.lineas[0], base.lineas[0]] }), { estado: 400 });
  assert.throws(() => validarVenta({ ...base, lineas: [{ ...base.lineas[0], cantidad: 1.5 }] }), { estado: 400 });
});

test('el inventario admite stock cero, pero no importes negativos ni versiones ausentes al editar', () => {
  const p = { codigo: ' aa-01 ', nombre: ' Agua ', categoria: 'Comida', precio: 750, stock: 0 };
  assert.equal(validarProducto(p).codigo, 'AA-01');
  assert.throws(() => validarProducto(p, true), { estado: 400 });
  assert.throws(() => validarProducto({ ...p, precio: -1 }), { estado: 400 });
  assert.throws(() => validarProducto({ ...p, stock: -1 }), { estado: 400 });
});

test('ropa y calzado exigen talla; el resto de categorías la descarta', () => {
  const base = { codigo: 'RB-01', nombre: 'Camisa', categoria: 'Ropa', precio: 25000, stock: 4 };
  assert.throws(() => validarProducto(base), { estado: 400 });
  const camisa = validarProducto({ ...base, talla: ' M ' });
  assert.equal(camisa.talla, 'M');
  const zapato = validarProducto({ ...base, categoria: 'Zapatos', talla: '42' });
  assert.equal(zapato.icono, 'zapato');
  assert.equal(validarProducto({ ...base, categoria: 'Comida', talla: 'Única' }).talla, '');
  assert.throws(() => validarProducto({ ...base, categoria: 'Ropa', talla: 'X'.repeat(21) }), { estado: 400 });
});
