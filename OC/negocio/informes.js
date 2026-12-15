import { ErrorOC } from './reglas.js';

const isoDia = (d) => [String(d.getFullYear()).padStart(4, '0'), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
const utcSQL = (d) => d.toISOString().slice(0, 23);
const zona = Intl.DateTimeFormat().resolvedOptions().timeZone;

function dia(texto) {
  if (typeof texto !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(texto)) throw new ErrorOC(400, 'Fecha no válida.');
  const [y, m, d] = texto.split('-').map(Number);
  const valor = new Date(y, m - 1, d);
  if (y < 1000 || y > 9998 || isoDia(valor) !== texto) throw new ErrorOC(400, 'Fecha no válida.');
  return valor;
}
function mover(d, dias = 0, meses = 0, anios = 0) {
  return new Date(d.getFullYear() + anios, d.getMonth() + meses, d.getDate() + dias);
}
export function periodoVentas(tipo = 'dia', referencia, ahora = new Date()) {
  const fecha = dia(referencia || isoDia(ahora));
  let inicio, desplazar;
  switch (tipo) {
    case 'dia': inicio = fecha; desplazar = (n) => mover(inicio, n); break;
    case 'semana': inicio = mover(fecha, -((fecha.getDay() + 6) % 7)); desplazar = (n) => mover(inicio, 7 * n); break;
    case 'mes': inicio = new Date(fecha.getFullYear(), fecha.getMonth(), 1); desplazar = (n) => mover(inicio, 0, n); break;
    case 'anio': inicio = new Date(fecha.getFullYear(), 0, 1); desplazar = (n) => mover(inicio, 0, 0, n); break;
    default: throw new ErrorOC(400, 'Periodo de ventas no válido.');
  }
  const previo = desplazar(-1), fin = desplazar(1);
  return {
    limites: [previo, inicio, fin].map(utcSQL),
    actual: { desde: isoDia(inicio), hasta: isoDia(mover(fin, -1)) },
    anterior: { desde: isoDia(previo), hasta: isoDia(mover(inicio, -1)) },
    hoy: isoDia(ahora), referencia: isoDia(fecha), siguiente: isoDia(fin), zona,
  };
}
function admin(usuario) {
  if (usuario.rol !== 'admin') throw new ErrorOC(403, 'Solo el administrador puede consultar los informes de toda la tienda.');
}
export function informes(repo) {
  return {
    async estadisticas(usuario, consulta) {
      admin(usuario);
      const { limites, ...informe } = periodoVentas(consulta.periodo, consulta.fecha);
      for (const p of [informe.actual, informe.anterior]) Object.assign(p, { total: 0, tickets: 0, unidades: 0, promedio: 0, efectivo: 0, tarjeta: 0 });
      for (const fila of await repo.resumen(limites)) {
        const p = informe[fila.periodo];
        p[fila.metodo] = Number(fila.total);
        p.total += Number(fila.total);
        p.tickets += Number(fila.tickets);
        p.unidades += Number(fila.unidades);
      }
      for (const p of [informe.actual, informe.anterior]) if (p.tickets) p.promedio = Math.round(p.total / p.tickets);
      return informe;
    },
    async historial(usuario, { desde, hasta, q = '', antes }) {
      admin(usuario);
      const inicio = desde ? dia(desde) : null, ultimo = hasta ? dia(hasta) : null;
      if (inicio && ultimo && inicio > ultimo) throw new ErrorOC(400, 'La fecha final debe ser igual o posterior a la inicial.');
      if (typeof q !== 'string' || q.length > 60) throw new ErrorOC(400, 'La búsqueda admite hasta 60 caracteres.');
      if (antes !== undefined && (typeof antes !== 'string' || !/^[1-9]\d{0,9}$/.test(antes) || Number(antes) > 2147483647)) throw new ErrorOC(400, 'Página no válida.');
      const filas = await repo.historial({ desde: inicio && utcSQL(inicio), fin: ultimo && utcSQL(mover(ultimo, 1)), q: q.trim(), antes: antes && Number(antes) });
      const ventas = filas.slice(0, 25);
      return { ventas, siguiente: filas.length > ventas.length ? ventas.at(-1).id : null, zona };
    },
  };
}
