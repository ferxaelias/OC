import { prepararFoto } from './imagenes.js';
import { ErrorOC, validarProducto, validarTicket, validarVenta } from './reglas.js';

const erroresDeVenta = {
  51001: [409, 'Esta operación ya se utilizó para otro ticket.'],
  51002: [409, 'Un producto ya no está disponible. Revisa el ticket.'],
  51003: [409, 'No hay suficientes existencias. Revisa las cantidades.'],
  51004: [409, 'Cambió un precio. Revisa el ticket antes de cobrar.'],
  51005: [400, 'El total del ticket supera el límite permitido.'],
  51006: [400, 'El pago no cubre el total.'],
  51007: [409, 'Los cobros están en pausa. El administrador puede encender el sistema desde Configuración.'],
};

export function tienda(repo, avisar) {
  async function ticket(id, usuario) {
    const venta = await repo.ticket(id, usuario);
    if (!venta) throw new ErrorOC(404, 'No se encontró ese ticket.');
    return venta;
  }
  return {
    sistema: repo.sistema,
    async cambiarSistema(usuario, datos) {
      if (usuario.rol !== 'admin') throw new ErrorOC(403, 'Solo el administrador puede cambiar el estado del sistema.');
      if (typeof datos?.encendido !== 'boolean') throw new ErrorOC(400, 'Indica si el sistema debe estar encendido.');
      const estado = await repo.cambiarSistema(datos.encendido);
      if (!estado) return repo.sistema();
      avisar('sistema');
      return estado;
    },
    productos: repo.productos,
    monedas: repo.monedas,
    async cambiarTasa(usuario, datos) {
      if (usuario.rol !== 'admin') throw new ErrorOC(403, 'Solo el administrador puede cambiar los tipos de cambio.');
      const codigo = typeof datos?.codigo === 'string' ? datos.codigo.trim().toUpperCase() : '';
      const tasa = typeof datos?.tasa === 'number' ? datos.tasa : Number(datos?.tasa);
      if (!/^[A-Z]{3}$/.test(codigo)) throw new ErrorOC(400, 'Elige una moneda válida.');
      if (codigo === 'MXN') throw new ErrorOC(400, 'El peso mexicano es la moneda base y no se puede cambiar.');
      if (!Number.isFinite(tasa) || tasa <= 0 || tasa > 100000000) throw new ErrorOC(400, 'El tipo de cambio debe ser un número mayor que cero.');
      const guardada = await repo.cambiarTasa(codigo, tasa);
      if (!guardada) throw new ErrorOC(404, 'La moneda no está en la lista.');
      avisar('monedas');
      return guardada;
    },
    async foto(id) {
      const imagen = await repo.foto(id);
      if (!imagen) throw new ErrorOC(404, 'El producto no tiene una foto disponible.');
      return imagen;
    },
    ventas: repo.ventas,
    ticket,
    async editarTicket(usuario, id, datos) {
      await ticket(id, usuario); // Empleado: solo sus tickets; admin: cualquiera.
      const cambios = validarTicket(datos);
      const guardado = await repo.editarTicket(id, cambios);
      if (!guardado) throw new ErrorOC(404, 'No se encontró ese ticket.');
      avisar('venta');
      return ticket(id, usuario);
    },
    async guardarProducto(usuario, datos, id) {
      if (usuario.rol !== 'admin') throw new ErrorOC(403, 'Solo el administrador puede modificar el inventario.');
      const p = validarProducto(datos, Boolean(id));
      p.imagen = await prepararFoto(datos.imagen);
      let guardado;
      try {
        guardado = await repo.guardarProducto(p, id);
      } catch (e) {
        if ([2601, 2627].includes(e.code)) throw new ErrorOC(409, 'Ese código ya pertenece a otro producto.');
        throw e;
      }
      if (!guardado) throw new ErrorOC(409, 'El producto cambió. Vuelve a abrirlo para editar sus datos actuales.');
      avisar('inventario');
      return guardado;
    },
    async vender(usuario, datos) {
      const venta = validarVenta(datos);
      let guardada;
      for (let intento = 0; ; intento++) {
        try {
          guardada = await repo.registrarVenta(usuario.id, venta);
          break;
        } catch (e) {
          if (e.code === 1205 && intento < 2) continue;
          if (erroresDeVenta[e.code]) throw new ErrorOC(...erroresDeVenta[e.code]);
          throw e;
        }
      }
      avisar('venta');
      return ticket(guardada.id, usuario);
    },
  };
}
