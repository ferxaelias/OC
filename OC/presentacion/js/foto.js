import { icono, urlFoto } from './comun.js';

export const campoFoto = `<fieldset class="campo-foto"><legend>Foto del producto (opcional)</legend>
  <div class="edicion-foto"><div class="marco-foto"><span data-sin-foto>${icono('inventario')}</span>
    <img data-preview alt="Vista previa del producto" hidden><video data-video autoplay muted playsinline hidden></video></div>
    <div class="opciones-foto"><button class="secundario" type="button" data-elegir>Elegir imagen</button>
    <button class="secundario" type="button" data-camara>Tomar foto</button>
    <button class="primario" type="button" data-capturar hidden>Capturar foto</button>
    <button class="secundario" type="button" data-detener hidden>Cancelar cámara</button>
    <button class="ver-ticket" type="button" data-quitar hidden>Quitar foto</button></div></div>
  <input type="file" data-archivo accept="image/jpeg,image/png,image/webp" aria-label="Archivo de imagen" hidden>
  <input type="file" data-nativa accept="image/*" capture="environment" aria-label="Foto de la cámara" hidden>
  <p class="nota" role="status" data-mensaje>JPG, PNG o WebP. Hasta 12 MB antes de reducir.</p></fieldset>`;

export function prepararCampoFoto(form, dialogo, producto) {
  const el = (s) => form.querySelector(`[data-${s}]`);
  const video = el('video'), previa = el('preview'), guardar = form.querySelector('#guardar-producto');
  let imagen, muestra = urlFoto(producto), flujo = null, ocupado = false, turno = 0;
  const visible = () => dialogo.open && form.isConnected;
  function pintar() {
    previa.hidden = !muestra || Boolean(flujo);
    if (muestra && previa.getAttribute('src') !== muestra) previa.src = muestra;
    if (!muestra) previa.removeAttribute('src');
    video.hidden = !flujo;
    el('sin-foto').hidden = Boolean(flujo || muestra);
    el('capturar').hidden = !flujo; el('detener').hidden = !flujo;
    el('quitar').hidden = !muestra || Boolean(flujo);
    el('quitar').disabled = ocupado;
    el('camara').hidden = Boolean(flujo);
    el('camara').disabled = el('elegir').disabled = ocupado;
    el('capturar').disabled = !video.videoWidth;
    guardar.disabled = ocupado || Boolean(flujo) || Boolean(dialogo.dataset.ocupado);
  }
  function detener() {
    flujo?.getTracks().forEach((t) => t.stop());
    flujo = null; video.srcObject = null;
  }
  function fotoDe(fuente, ancho, alto) {
    if (!ancho || !alto || ancho * alto > 24000000) throw new Error('Usa una imagen de hasta 24 megapíxeles.');
    const escala = Math.min(1, 768 / Math.max(ancho, alto));
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.max(1, Math.round(ancho * escala)); lienzo.height = Math.max(1, Math.round(alto * escala));
    const ctx = lienzo.getContext('2d');
    ctx.fillStyle = 'white'; ctx.fillRect(0, 0, lienzo.width, lienzo.height);
    ctx.drawImage(fuente, 0, 0, lienzo.width, lienzo.height);
    muestra = lienzo.toDataURL('image/jpeg', .84);
    imagen = muestra.split(',')[1];
    el('mensaje').textContent = 'Foto lista. Guarda el producto para aplicarla.';
  }
  async function cargar(input) {
    const archivo = input.files[0];
    if (!archivo) return;
    const actual = ++turno;
    detener(); ocupado = true; pintar();
    let url;
    try {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(archivo.type) || archivo.size > 12 * 1024 * 1024) {
        throw new Error('Elige un archivo JPG, PNG o WebP de hasta 12 MB.');
      }
      const img = new Image();
      url = URL.createObjectURL(archivo); img.src = url;
      await img.decode();
      if (actual === turno && visible()) fotoDe(img, img.naturalWidth, img.naturalHeight);
    } catch (e) {
      if (actual === turno && visible()) el('mensaje').textContent = e instanceof DOMException ? 'La imagen no se pudo abrir. Prueba con otra.' : e.message;
    } finally {
      if (url) URL.revokeObjectURL(url);
      input.value = '';
      if (actual === turno && visible()) { ocupado = false; pintar(); }
    }
  }
  el('archivo').addEventListener('change', (e) => cargar(e.target));
  el('nativa').addEventListener('change', (e) => cargar(e.target));
  el('elegir').addEventListener('click', () => el('archivo').click());
  el('camara').addEventListener('click', async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      el('mensaje').textContent = 'Usa la cámara del dispositivo o elige una imagen. La vista en directo requiere HTTPS o localhost.';
      el('nativa').click();
      return;
    }
    const actual = ++turno;
    ocupado = true; el('mensaje').textContent = 'Esperando permiso para usar la cámara…'; pintar();
    try {
      const nuevo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
      if (actual !== turno || !visible()) { nuevo.getTracks().forEach((t) => t.stop()); return; }
      flujo = nuevo; video.srcObject = nuevo; pintar();
      await video.play();
      if (actual === turno && visible()) el('mensaje').textContent = 'Encuadra el producto y pulsa Capturar foto.';
    } catch {
      if (actual === turno && visible()) { detener(); el('mensaje').textContent = 'No se pudo abrir la cámara. Revisa su permiso o usa Elegir imagen.'; }
    } finally {
      if (actual === turno && visible()) { ocupado = false; pintar(); }
    }
  });
  video.addEventListener('loadeddata', pintar);
  el('capturar').addEventListener('click', () => {
    try { fotoDe(video, video.videoWidth, video.videoHeight); }
    catch (e) { el('mensaje').textContent = e.message; }
    turno++; detener(); ocupado = false; pintar();
  });
  el('detener').addEventListener('click', () => {
    turno++; detener(); ocupado = false; el('mensaje').textContent = 'Cámara cerrada.'; pintar();
  });
  el('quitar').addEventListener('click', () => { imagen = null; muestra = ''; el('mensaje').textContent = 'Se guardará sin foto.'; pintar(); });
  function cerrar() {
    if (visible()) return;
    turno++; detener();
    dialogo.removeEventListener('close', cerrar);
    window.removeEventListener('pagehide', cerrarPagina);
  }
  function cerrarPagina() { turno++; detener(); ocupado = false; pintar(); }
  dialogo.addEventListener('close', cerrar);
  window.addEventListener('pagehide', cerrarPagina);
  pintar();
  return { valor: () => imagen };
}
