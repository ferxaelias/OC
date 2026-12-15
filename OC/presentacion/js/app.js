import { $, api, configurarMonedas, elegirMoneda, errorEn, icono, monedaActual, notificar, prepararDialogo } from './comun.js';
import { crearCaja } from './caja.js';
import { crearConfiguracion } from './configuracion.js';
import { crearGestion } from './gestion.js';
import { crearInformes } from './informes.js';
import { crearMonedas } from './monedas.js';

const estado = { usuario: null, vista: 'caja', productos: [], categorias: [], ventas: [], sistema: null, monedas: [] };
const vistas = {
  caja: ['01', 'Caja', 'Caja de venta', 'Agrega productos al ticket para registrar una venta.'],
  inventario: ['02', 'Inventario', 'Inventario', 'Consulta precios, existencias y productos con stock bajo.'],
  ventas: ['03', 'Ventas', 'Historial de ventas', 'Consulta los cobros registrados y vuelve a imprimir sus tickets.'],
  estadisticas: ['04', 'Estadísticas', 'Estadísticas de ventas', 'Compara lo vendido con el periodo anterior. Los importes se muestran en la moneda elegida.'],
  configuracion: ['05', 'Configuración', 'Configuración', 'Administra los cobros, la moneda de visualización y los tipos de cambio de todas las terminales de OC.'],
};
let eventos;
let revision = 0;
let enVivo = false;
let datosListos = false;
const caja = crearCaja(estado, refrescar);
const configuracion = crearConfiguracion(estado, refrescar);
const gestion = crearGestion(estado, refrescar);
const informes = crearInformes(estado, () => navegar('ventas'));
const monedas = crearMonedas(estado, refrescar);
prepararDialogo();

function indicador() {
  const activo = enVivo && datosListos;
  $('#sincronia').classList.toggle('espera', !activo);
  $('#sincronia span').textContent = activo ? 'En vivo' : enVivo ? 'Sincronizando' : 'Reconectando';
}
async function refrescar() {
  if (!estado.usuario) return;
  const actual = ++revision;
  try {
    const [catalogo, ventas, sistema, divisas] = await Promise.all([
      api('/productos'), estado.usuario.rol === 'admin' ? [] : api('/ventas'), api('/sistema'), api('/monedas')]);
    if (actual !== revision) return;
    estado.monedas = divisas.monedas;
    configurarMonedas(divisas.monedas);
    const guardada = localStorage.getItem('oc:moneda');
    if (guardada && guardada !== monedaActual()) elegirMoneda(guardada);
    rotuloMoneda();
    Object.assign(estado, catalogo, { ventas, sistema });
    datosListos = true;
    gestion.actualizar();
    monedas.actualizar();
    void informes.actualizar();
  } catch (e) {
    if (actual !== revision || !estado.usuario) return;
    datosListos = false;
    estado.sistema = null;
    notificar(e.message, true);
  }
  caja.actualizar();
  configuracion.actualizar();
  indicador();
}
function rotuloMoneda() { $('#moneda-actual').textContent = `MONEDA ${monedaActual()}`; }
function navegar(vista) {
  const privada = ['estadisticas'].includes(vista);
  if (privada && estado.usuario?.rol !== 'admin') return;
  estado.vista = vista;
  const [numero, ruta, titulo, descripcion] = vistas[vista];
  $('#apartado').textContent = `${privada ? 'ADMINISTRACIÓN' : 'OPERACIÓN'} / ${numero}`;
  $('#ruta').textContent = ruta;
  $('#titulo').replaceChildren(titulo, Object.assign(document.createElement('span'), { textContent: '.' }));
  $('#bajada').textContent = descripcion;
  $('#sello').hidden = vista === 'inventario' && estado.usuario?.rol === 'admin';
  $('#nuevo-producto').hidden = !$('#sello').hidden;
  for (const b of document.querySelectorAll('[data-vista]')) {
    const activo = b.dataset.vista === vista;
    if (activo) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    $(`#panel-${b.dataset.vista}`).hidden = !activo;
  }
  caja.actualizar();
  gestion.actualizar();
  monedas.actualizar();
  void informes.actualizar();
}
function conectarEventos() {
  eventos?.close();
  const canal = eventos = new EventSource('/api/eventos');
  canal.onopen = () => {
    if (eventos !== canal) return;
    enVivo = true;
    indicador();
    // Al reconectar, recupera también los cambios ocurridos durante la desconexión.
    void refrescar();
  };
  canal.addEventListener('actualizar', () => { if (eventos === canal) void refrescar(); });
  canal.addEventListener('fin', () => { if (eventos === canal) salirLocal('Tu sesión terminó. Vuelve a ingresar.'); });
  canal.onerror = () => {
    if (eventos !== canal) return;
    enVivo = false;
    indicador();
    if (canal.readyState === EventSource.CLOSED) {
      api('/sesion').then(() => { if (eventos === canal) conectarEventos(); })
        .catch((e) => { if (eventos === canal && e.estado === 401) salirLocal('Tu sesión terminó. Vuelve a ingresar.'); });
    }
  };
}
function reloj() {
  const d = new Date();
  $('#fecha-hoy').dateTime = d.toISOString();
  $('#fecha-hoy').textContent = new Intl.DateTimeFormat('es-MX', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(d);
}
function entrar(usuario) {
  estado.usuario = usuario;
  $('#clave').value = '';
  $('#acceso').hidden = true;
  $('#aplicacion').hidden = false;
  $('#avatar').textContent = usuario.rol === 'admin' ? 'AD' : 'EM';
  $('#nombre-perfil').textContent = usuario.nombre;
  document.title = 'OC · Terminal de venta';
  caja.entrar();
  configuracion.actualizar();
  gestion.limpiar();
  informes.limpiar();
  navegar('caja');
  reloj();
  indicador();
  void refrescar();
  conectarEventos();
}
function salirLocal(mensaje = '') {
  eventos?.close();
  eventos = null;
  revision++;
  if ($('#dialogo').open) $('#dialogo').close();
  $('#dialogo').replaceChildren();
  caja.salir();
  Object.assign(estado, { usuario: null, productos: [], categorias: [], ventas: [], vista: 'caja', sistema: null, monedas: [] });
  informes.limpiar();
  monedas.limpiar();
  configuracion.actualizar();
  datosListos = false;
  enVivo = false;
  $('#aplicacion').hidden = true;
  $('#acceso').hidden = false;
  $('#avisos').replaceChildren();
  $('#clave').value = '';
  $('#clave').type = 'password';
  $('#ver-clave').innerHTML = icono('ojo');
  $('#ver-clave').setAttribute('aria-pressed', 'false');
  $('#ver-clave').setAttribute('aria-label', 'Mostrar contraseña');
  errorEn($('#error-acceso'), mensaje);
  document.title = 'OC · Punto de venta';
  $('#clave').focus();
}

$('.navegacion').addEventListener('click', (e) => {
  const b = e.target.closest('[data-vista]');
  if (b) navegar(b.dataset.vista);
});
const metaTema = document.querySelector('meta[name="theme-color"]');
function elegirTema(tema) {
  document.documentElement.dataset.tema = tema === 'noche' ? 'noche' : 'dia';
  try { localStorage.setItem('oc:tema', document.documentElement.dataset.tema); } catch { /* modo privado */ }
  pintarTema();
}
function pintarTema() {
  const noche = document.documentElement.dataset.tema === 'noche';
  $('#tema').innerHTML = icono(noche ? 'sol' : 'luna');
  $('#tema').title = noche ? 'Cambiar a modo día' : 'Cambiar a modo nocturno';
  $('#tema').setAttribute('aria-label', $('#tema').title);
  $('#tema').setAttribute('aria-pressed', String(noche));
  for (const b of document.querySelectorAll('#tema-opciones [data-tema-op]')) {
    b.setAttribute('aria-pressed', String(b.dataset.temaOp === (noche ? 'noche' : 'dia')));
  }
  if (metaTema) metaTema.content = noche ? '#0d1510' : '#20392e';
}
$('#tema').addEventListener('click', () => elegirTema(document.documentElement.dataset.tema === 'noche' ? 'dia' : 'noche'));
$('#tema-opciones').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tema-op]');
  if (b) elegirTema(b.dataset.temaOp);
});
pintarTema();
rotuloMoneda();
$('#sincronia').addEventListener('click', () => { void refrescar(); if (!enVivo) conectarEventos(); });
window.addEventListener('oc:moneda', (e) => {
  localStorage.setItem('oc:moneda', e.detail);
  rotuloMoneda();
  gestion.actualizar();
  caja.actualizar();
  void informes.actualizar();
});
$('#salir').addEventListener('click', async () => {
  try { await api('/sesion', 'DELETE'); salirLocal(); }
  catch (e) { if (e.estado === 401) salirLocal(); else notificar(e.message, true); }
});
$('#form-acceso').addEventListener('change', (e) => {
  if (e.target.name === 'perfil') { $('#usuario').value = e.target.value; errorEn($('#error-acceso')); $('#clave').value = ''; $('#clave').focus(); }
});
$('#ver-clave').addEventListener('click', () => {
  const mostrar = $('#clave').type === 'password';
  $('#clave').type = mostrar ? 'text' : 'password';
  $('#ver-clave').innerHTML = icono(mostrar ? 'ojo-no' : 'ojo');
  $('#ver-clave').setAttribute('aria-pressed', String(mostrar));
  $('#ver-clave').setAttribute('aria-label', mostrar ? 'Ocultar contraseña' : 'Mostrar contraseña');
});
$('#form-acceso').addEventListener('submit', async (e) => {
  e.preventDefault();
  if ($('#entrar').disabled) return;
  $('#entrar').disabled = true;
  errorEn($('#error-acceso'));
  try { entrar(await api('/sesion', 'POST', { usuario: $('#usuario').value, clave: $('#clave').value })); }
  catch (err) { errorEn($('#error-acceso'), err.message); }
  finally { $('#entrar').disabled = false; }
});
window.addEventListener('sesion-vencida', () => { if (estado.usuario) salirLocal('Tu sesión terminó. Vuelve a ingresar.'); });
window.addEventListener('keydown', (e) => {
  if (e.key === 'F2' && estado.usuario && estado.vista === 'caja' && !$('#dialogo').open) {
    e.preventDefault(); $('#buscar-caja').focus(); $('#buscar-caja').select();
  }
});
setInterval(() => { if (estado.usuario) { reloj(); informes.comprobarDia(); } }, 30000);
try {
  const sesion = await api('/sesion');
  if (!estado.usuario && sesion) entrar(sesion);
} catch (e) { if (e.estado !== 401 && !estado.usuario) errorEn($('#error-acceso'), e.message); }
