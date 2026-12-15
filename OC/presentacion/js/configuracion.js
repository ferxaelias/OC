import { $, abrirDialogo, api, fecha, notificar } from './comun.js';

export function crearConfiguracion(estado, refrescar) {
  let guardando = null;
  const encender = $('#encender-sistema');
  const pausar = $('#pausar-sistema');

  function actualizar() {
    const admin = estado.usuario?.rol === 'admin';
    const sistema = estado.sistema;
    encender.disabled = !admin || !sistema || sistema.encendido || guardando === estado.usuario;
    pausar.hidden = !admin || !sistema?.encendido;
    pausar.disabled = guardando === estado.usuario;
    $('#estado-sistema').textContent = !sistema ? 'Sin confirmar' : sistema.encendido ? 'Encendido' : 'En pausa';
    $('#estado-sistema').classList.toggle('baja', !sistema?.encendido);
    $('#descripcion-sistema').textContent = !sistema ? 'Esperando el estado del servidor. Puedes volver a consultar desde la barra superior.' :
      sistema.encendido ? 'Todas las cajas pueden registrar ventas. Puedes pausar los cobros sin cerrar las sesiones.' :
      'Enciende el sistema para que todas las cajas puedan cobrar. Los tickets que estén en preparación se conservan.';
    $('#cambio-sistema').textContent = (sistema ? `Último cambio: ${fecha(sistema.actualizado)}` : '') +
      (admin ? '' : ' · Solo el administrador puede cambiar el estado.');
  }

  async function cambiar(encendido) {
    const usuario = estado.usuario;
    if (usuario?.rol !== 'admin' || guardando === usuario || !estado.sistema || estado.sistema.encendido === encendido) return;
    guardando = usuario;
    actualizar();
    try {
      await api('/sistema', 'PUT', { encendido });
      if (estado.usuario === usuario) notificar(encendido ? 'Sistema encendido. Las cajas ya pueden cobrar.' : 'Cobros en pausa en todas las cajas.');
    } catch (e) {
      if (estado.usuario === usuario) notificar(e.message, true);
    } finally {
      if (estado.usuario === usuario) await refrescar();
      if (guardando === usuario) guardando = null;
      actualizar();
    }
  }

  encender.addEventListener('click', () => cambiar(true));
  pausar.addEventListener('click', () => {
    if (estado.usuario?.rol !== 'admin' || !estado.sistema?.encendido) return;
    const d = abrirDialogo('CONFIGURACIÓN / CAJAS', '¿Pausar los cobros?',
      '<p class="descripcion">Ninguna caja podrá registrar ventas nuevas hasta que vuelvas a encender el sistema. Los tickets en preparación se conservarán.</p><div class="modal-acciones"><button class="secundario" data-cerrar>Cancelar</button><button class="primario" id="confirmar-pausa">Confirmar pausa</button></div>');
    $('#confirmar-pausa').addEventListener('click', () => { d.close(); void cambiar(false); });
  });
  return { actualizar };
}
