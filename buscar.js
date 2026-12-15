import { $, esc, ICONOS, leer, guardar, aviso, decodificar, esLink, normalizar, tiempo, vacio, plural } from "./util.js";
import { CONFIG, DRIVE, SUBIDA, YOUTUBE, json, google, sesion, entrar, manejarError, buscarCarpeta, carpetaMusica } from "./google.js";
import { estado, ponerPedidos } from "./datos.js";
import { filaCancion, filaColeccion, coleccion, artistas } from "./vistas.js";
import { abrirHoja, abrirPantalla, refrescarVisibles } from "./navegacion.js";
import { observarPortadas } from "./portadas.js";

const COMANDO = "python3 ~/Documents/musica/bajar.py";
const modo = () => leer("modo", "iphone");
let resultados = [];
let ultimaBusqueda = "";
let buscando = false;
let raizBuscar = null;

const duracionISO = (t) => {
  const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(t || "");
  if (!m) return "";
  const s = (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
  return s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s % 3600 / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}` : tiempo(s);
};
const vistas = (n) => {
  n = Number(n || 0);
  if (n >= 1e9) return `${(n / 1e9).toFixed(1).replace(".", ",")} mil M vistas`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace(".", ",")} M vistas`;
  if (n >= 1e3) return `${Math.round(n / 1e3)} mil vistas`;
  return n ? `${n} vistas` : "";
};

export function yaLaTengo(titulo) {
  const buscado = normalizar(titulo);
  if (buscado.length < 4) return false;
  return estado.canciones.some((c) => { const n = normalizar(c.nombre); return n && (n.includes(buscado) || buscado.includes(n)); });
}

export async function buscarEnYoutube(texto) {
  const r = await json(`${YOUTUBE}/search?` + new URLSearchParams({ part: "snippet", type: "video", maxResults: 15, q: texto }));
  const ids = (r.items || []).map((x) => x.id?.videoId).filter(Boolean);
  const detalles = ids.length ? await json(`${YOUTUBE}/videos?` + new URLSearchParams({ part: "contentDetails,statistics", id: ids.join(",") })) : { items: [] };
  const porId = Object.fromEntries((detalles.items || []).map((d) => [d.id, d]));
  return (r.items || []).filter((x) => x.id?.videoId && x.snippet?.liveBroadcastContent !== "live").map((x) => ({
    id: x.id.videoId,
    titulo: decodificar(x.snippet.title),
    canal: decodificar(x.snippet.channelTitle || ""),
    miniatura: x.snippet.thumbnails?.medium?.url || `https://i.ytimg.com/vi/${x.id.videoId}/mqdefault.jpg`,
    duracion: duracionISO(porId[x.id.videoId]?.contentDetails?.duration),
    vistas: vistas(porId[x.id.videoId]?.statistics?.viewCount),
  }));
}

export function mensajeYoutube(error) {
  if (error.razon === "quotaExceeded") return "Se acabaron las búsquedas de hoy (Google da unas 100 diarias). Igual puedes bajarla por nombre.";
  if (["accessNotConfigured", "SERVICE_DISABLED"].includes(error.razon) || /has not been used|is disabled/i.test(error.message)) return "Falta activar YouTube Data API v3 en tu proyecto de Google Cloud.";
  if (["insufficientPermissions", "ACCESS_TOKEN_SCOPE_INSUFFICIENT"].includes(error.razon) || error.estado === 403) return "Falta el permiso de YouTube. Sal y vuelve a entrar aceptando todos los permisos.";
  return manejarError(error);
}

function recordarBusqueda(texto) {
  guardar("busquedas", [texto, ...leer("busquedas", []).filter((b) => b.toLowerCase() !== texto.toLowerCase())].slice(0, 8));
}

async function buscar(texto) {
  texto = texto.trim();
  if (!texto) return;
  if (esLink(texto)) { bajar(texto, texto); return; }
  recordarBusqueda(texto);
  ultimaBusqueda = texto;
  buscando = true;
  resultados = [];
  $("#carga").classList.add("activa");
  pintarCuerpo();
  try {
    resultados = await buscarEnYoutube(texto);
    buscando = false;
    pintarCuerpo();
  } catch (error) {
    buscando = false;
    resultados = [];
    $("#cuerpoBuscar").innerHTML = vacio("alerta", "No se pudo buscar", esc(mensajeYoutube(error)), `<button class="boton" data-accion="bajar-nombre">Bajar “${esc(texto)}”</button>`);
  } finally {
    $("#carga").classList.remove("activa");
  }
}

export function enBiblioteca(texto) {
  const palabras = normalizar(texto).split(" ").filter(Boolean);
  if (!palabras.length) return { canciones: [], artistas: [] };
  const coincide = (t) => palabras.every((p) => normalizar(t).includes(p));
  return {
    canciones: estado.canciones.filter((c) => coincide(c.nombre)).slice(0, 8),
    artistas: artistas().filter((a) => coincide(a.nombre)).slice(0, 3),
  };
}

function filaResultado(r, i, pedidosIds) {
  const pedido = pedidosIds.has(r.id);
  return `
    <div class="fila" data-resultado="${i}">
      <img class="mini" src="${esc(r.miniatura)}" loading="lazy" alt="">
      <div class="info"><div class="titulo">${esc(r.titulo)}</div><div class="meta">${esc([r.canal, r.duracion, r.vistas].filter(Boolean).join(" · "))}</div>
        ${yaLaTengo(r.titulo) ? '<span class="insignia">Ya la tienes</span>' : ""}</div>
      ${pedido ? `<button class="accion verde" aria-label="Pedida">${ICONOS.reloj}</button>` : `<button class="accion verde" data-bajar="${i}" aria-label="Bajar">${ICONOS.guardar}</button>`}
    </div>`;
}

function pintarCuerpo() {
  if (!raizBuscar) return;
  const cuerpo = $("#cuerpoBuscar", raizBuscar);
  const texto = $("#q", raizBuscar).value.trim();
  $(".limpiar", raizBuscar).classList.toggle("oculto", !texto);
  const nota = `<div class="nota-buscar">${modo() === "iphone" ? "Toca ↓ y la canción se baja en tu iPhone con a-Shell." : "Lo que bajes se descarga cuando abras el programa en el PC."}</div>`;
  if (!texto) {
    const recientes = leer("busquedas", []);
    cuerpo.innerHTML = nota + `<div class="nota-buscar">¿Solo quieres oírla ya? Usa el apartado <b>Online</b>.</div>` + (recientes.length
      ? `<div class="titulo-seccion">Búsquedas recientes</div><div class="filas">${recientes.map((b) => `<div class="fila" data-reciente="${esc(b)}"><div class="tapa">${ICONOS.buscar}</div><div class="info"><div class="titulo">${esc(b)}</div></div><button class="accion" data-quitar-reciente="${esc(b)}" aria-label="Quitar">${ICONOS.cerrar}</button></div>`).join("")}</div>`
      : vacio("guardar", "Baja canciones a tu Drive", "Escribe una canción o un artista y presiona Buscar. También puedes pegar un link de YouTube. Lo que bajes queda en tu biblioteca para siempre."));
    return;
  }
  const propio = enBiblioteca(texto);
  let html = "";
  if (propio.artistas.length || propio.canciones.length) {
    html += `<div class="titulo-seccion">En tu biblioteca</div><div class="filas" data-seccion="biblioteca">
      ${propio.artistas.map((a) => filaColeccion(coleccion({ tipo: "artista", id: a.nombre }))).join("")}
      ${propio.canciones.map((c, i) => filaCancion(c, i)).join("")}</div>`;
  }
  if (ultimaBusqueda === texto && !buscando) {
    const pedidosIds = new Set(estado.pedidos.map((p) => p.datos.id).filter(Boolean));
    html += resultados.length
      ? `<div class="titulo-seccion">En YouTube</div><div class="filas">${resultados.map((r, i) => filaResultado(r, i, pedidosIds)).join("")}</div>`
      : vacio("buscar", "Sin resultados en YouTube", "Prueba con otras palabras.", `<button class="boton" data-accion="bajar-nombre">Bajar “${esc(texto)}” igual</button>`);
  } else if (!buscando) {
    html += `<button class="boton-yt" data-accion="buscar-yt">Buscar “${esc(texto)}” en YouTube</button>`;
  }
  cuerpo.innerHTML = nota + html;
  const seccion = $("[data-seccion='biblioteca']", cuerpo);
  if (seccion) { seccion.canciones = propio.canciones; seccion.origen = { tipo: "buscar", id: texto, titulo: `Búsqueda: ${texto}` }; }
  observarPortadas(cuerpo);
}

export function pintarBuscar(raiz) {
  raizBuscar = raiz;
  if (!$("#q", raiz)) {
    raiz.innerHTML = `
      <div class="encabezado"><h1>Descargar</h1><button class="icono-btn" data-accion="ajustes" aria-label="Cómo bajar">${ICONOS.ajustes}</button></div>
      <label class="campo"><span>${ICONOS.buscar}</span>
        <input id="q" type="search" enterkeyhint="search" placeholder="¿Qué canción quieres bajar?" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false">
        <button class="limpiar oculto" type="button" aria-label="Borrar">${ICONOS.cerrar}</button></label>
      <div class="carga" id="carga"></div>
      <div id="cuerpoBuscar"></div>`;
    const q = $("#q", raiz);
    q.addEventListener("input", pintarCuerpo);
    q.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      q.blur();
      buscar(q.value);
      if (esLink(q.value.trim())) q.value = "";
    });
    $(".limpiar", raiz).addEventListener("click", (e) => { e.preventDefault(); q.value = ""; pintarCuerpo(); q.focus(); });
    raiz.addEventListener("click", (e) => {
      const quitar = e.target.closest("[data-quitar-reciente]");
      if (quitar) { guardar("busquedas", leer("busquedas", []).filter((b) => b !== quitar.dataset.quitarReciente)); return pintarCuerpo(); }
      const reciente = e.target.closest("[data-reciente]");
      if (reciente) { q.value = reciente.dataset.reciente; return buscar(q.value); }
      const boton = e.target.closest("[data-bajar]");
      if (boton) {
        const r = resultados[boton.dataset.bajar];
        if (r) bajar(`https://www.youtube.com/watch?v=${r.id}`, r.titulo, r);
        return;
      }
      const accion = e.target.closest("[data-accion]")?.dataset.accion;
      if (accion === "buscar-yt") buscar(q.value);
      if (accion === "bajar-nombre") bajar(q.value.trim(), q.value.trim());
    });
  }
  pintarCuerpo();
}

async function copiar(texto) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = texto;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, texto.length);
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}

const base64url = (texto) => btoa(unescape(encodeURIComponent(texto))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export function bajar(enlace, nombre, resultado) {
  if (modo() === "pc") return pedir(resultado ? { url: enlace, titulo: resultado.titulo, miniatura: resultado.miniatura, id: resultado.id } : { texto: enlace }, nombre);
  bajarEnIphone(enlace, nombre);
}

async function bajarEnIphone(enlace, nombre) {
  const s = sesion();
  if (!s || s.expira < Date.now() + 10 * 60000) {
    aviso("Tu sesión de Google está por vencer. Entra otra vez y vuelve a tocar ↓", 4000);
    setTimeout(entrar, 1500);
    return;
  }
  const carpeta = leer(`carpeta:root:${CONFIG.carpeta}`, null);
  if (!carpeta) {
    aviso("Preparando tu carpeta de Drive… toca ↓ otra vez en un segundo");
    carpetaMusica(true).catch((error) => aviso(manejarError(error)));
    return;
  }
  const carga = base64url(JSON.stringify({ u: enlace, t: s.token, c: carpeta, n: nombre }));
  if (leer("usar_atajo", false)) {
    location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(CONFIG.atajo || "Bajar Musica")}&input=text&text=${encodeURIComponent(carga)}`;
    return;
  }
  if (await copiar(`${COMANDO} ${carga}`)) {
    aviso("Orden copiada. En a-Shell mantén presionado, pega y presiona Enter", 5000);
    setTimeout(() => { location.href = "ashell://"; }, 900);
  } else {
    aviso("No se pudo copiar. Revisa los permisos del portapapeles");
  }
}

async function pedir(datos, nombre) {
  try {
    const carpeta = await carpetaMusica(true);
    const carpetaPedidos = await buscarCarpeta("_pedidos", carpeta, true);
    const limite = "limite" + Date.now();
    const meta = { name: `pedido-${Date.now()}.json`, parents: [carpetaPedidos], mimeType: "application/json" };
    const contenido = { ...datos, estado: "pendiente", creado: new Date().toISOString() };
    const cuerpo = `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${limite}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(contenido)}\r\n--${limite}--`;
    await google(`${SUBIDA}/files?uploadType=multipart&fields=id`, { method: "POST", headers: { "Content-Type": `multipart/related; boundary=${limite}` }, body: cuerpo });
    aviso(`Pedida: ${nombre.length > 40 ? nombre.slice(0, 38) + "…" : nombre}. Se baja cuando prendas el PC`, 3500);
    await cargarPedidos();
    pintarCuerpo();
  } catch (error) {
    aviso(manejarError(error));
  }
}

export async function cargarPedidos() {
  const carpeta = await carpetaMusica();
  const carpetaPedidos = carpeta && await buscarCarpeta("_pedidos", carpeta, false);
  if (!carpetaPedidos) { ponerPedidos([]); return; }
  const r = await json(`${DRIVE}/files?` + new URLSearchParams({
    q: `'${carpetaPedidos}' in parents and trashed=false and name contains 'pedido-'`,
    fields: "files(id,name,createdTime)", orderBy: "createdTime desc", pageSize: 100,
  }));
  ponerPedidos(await Promise.all((r.files || []).map(async (f) => {
    let datos = {};
    try { datos = await json(`${DRIVE}/files/${f.id}?alt=media`); } catch {}
    return { id: f.id, datos };
  })));
}

function pintarPedidos(pantalla) {
  const filas = estado.pedidos.map((p) => {
    const d = p.datos;
    const nombre = d.titulo || d.texto || d.url || "Canción";
    const estados = { pendiente: ["Esperando al PC", ""], descargando: ["Bajando en el PC…", "verde"], error: [d.error || "No se pudo bajar", "mal"] };
    const [texto, clase] = estados[d.estado] || estados.pendiente;
    const portada = d.miniatura ? `<img class="mini" src="${esc(d.miniatura)}" alt="">` : `<div class="tapa">${ICONOS.nota}</div>`;
    return `<div class="fila">${portada}<div class="info"><div class="titulo">${esc(nombre)}</div><div class="meta"><span class="${clase}">${esc(texto)}</span></div></div>
      <button class="accion" data-borrar-pedido="${esc(p.id)}" aria-label="Quitar">${ICONOS.cerrar}</button></div>`;
  }).join("");
  pantalla.innerHTML = `
    <div class="encabezado"><button class="icono-btn" data-volver aria-label="Atrás">${ICONOS.atras}</button><h1>Pedidos al PC</h1>
      <button class="icono-btn" data-accion="refrescar-pedidos" aria-label="Actualizar">${ICONOS.refrescar}</button></div>
    <div class="nota-buscar">Se bajan solos cuando el PC está prendido con el programa abierto.</div>
    <div class="filas">${filas || vacio("pedidos", "No hay pedidos", "Cuando pidas canciones en modo PC, aquí ves si ya se bajaron.")}</div>`;
}

function abrirPedidos() {
  const pantalla = abrirPantalla(pintarPedidos);
  pantalla.addEventListener("click", async (e) => {
    const borrar = e.target.closest("[data-borrar-pedido]");
    if (borrar) {
      try {
        await google(`${DRIVE}/files/${borrar.dataset.borrarPedido}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trashed: true }) });
        ponerPedidos(estado.pedidos.filter((p) => p.id !== borrar.dataset.borrarPedido));
      } catch (error) {
        aviso(manejarError(error));
      }
    }
    if (e.target.closest("[data-accion='refrescar-pedidos']")) cargarPedidos().catch((error) => aviso(manejarError(error)));
  });
  cargarPedidos().catch(() => {});
}

function abrirAjustes() {
  abrirHoja((cuerpo) => {
    const script = new URL("bajar.py", location.href.split("#")[0]).href;
    cuerpo.innerHTML = `
      <div class="agarre"></div>
      <h2>Cómo bajar canciones</h2>
      <div class="sub">Elige quién descarga lo que buscas.</div>
      <div class="segmento"><button data-modo="iphone">En este iPhone</button><button data-modo="pc">En el PC</button></div>
      <div id="pasosIphone">
        <div class="paso"><div class="numero">1</div><div><h4>Instala a-Shell</h4><p>Es gratis. Es la app que descarga la música dentro de tu iPhone.</p>
          <div class="botones"><a class="boton-chico" href="https://apps.apple.com/app/id1473805438">Abrir App Store</a></div></div></div>
        <div class="paso"><div class="numero">2</div><div><h4>Prepárala (una sola vez)</h4><p>Son dos comandos. Copia el primero, pégalo en a-Shell y presiona Enter; cuando termine, haz lo mismo con el segundo. Uno a la vez.</p>
          <div class="botones"><button class="boton-chico primario" id="copiarScript">1. Copiar comando</button><button class="boton-chico primario" id="copiarYtdlp">2. Copiar comando</button><a class="boton-chico" href="ashell://">Abrir a-Shell</a></div></div></div>
        <div class="paso"><div class="numero">3</div><div><h4>Listo para bajar</h4><p>Al tocar <b>↓</b> se copia la orden y se abre a-Shell: mantén presionado, pega y presiona Enter. Cuando diga <b>✓ Lista</b>, vuelve aquí.</p></div></div>
        <div class="paso"><div class="numero">★</div><div><h4>Opcional: atajo de un toque</h4><p>Atajo llamado <code>${esc(CONFIG.atajo || "Bajar Musica")}</code> con la acción de a-Shell <b>Ejecutar comando</b>: <code>${COMANDO}</code> + espacio + <b>Entrada de atajo</b>.</p>
          <label class="interruptor"><span>Usar el atajo</span><input type="checkbox" id="usarAtajo"></label>
          <p class="nota-atajo" style="margin-top:8px">Ojo: con el atajo, a-Shell baja <b>sin mostrar el progreso</b>. Espera un minuto, vuelve aquí y la canción aparece en Recién agregadas. Si no aparece, apágalo y usa el modo de pegar.</p></div></div>
      </div>
      <div id="pasosPc">
        <div class="paso"><div class="numero">1</div><div><h4>Pide desde aquí</h4><p>Lo que pidas queda guardado en tu Google Drive.</p></div></div>
        <div class="paso"><div class="numero">2</div><div><h4>El PC lo baja</h4><p>Apenas abras el Descargador de Música en el PC, baja los pedidos y aparecen en tu biblioteca. Los ves en Tu biblioteca → Pedidos al PC.</p></div></div>
      </div>
      <div class="acciones-hoja"><button class="primario" data-cerrar-hoja>Listo</button></div>`;
    const pintar = () => {
      cuerpo.querySelectorAll("[data-modo]").forEach((b) => b.classList.toggle("activo", b.dataset.modo === modo()));
      $("#pasosIphone", cuerpo).classList.toggle("oculto", modo() !== "iphone");
      $("#pasosPc", cuerpo).classList.toggle("oculto", modo() !== "pc");
      $("#usarAtajo", cuerpo).checked = leer("usar_atajo", false);
      $(".nota-atajo", cuerpo).classList.toggle("oculto", !leer("usar_atajo", false));
    };
    cuerpo.addEventListener("click", (e) => {
      const b = e.target.closest("[data-modo]");
      if (b) { guardar("modo", b.dataset.modo); pintar(); pintarCuerpo(); refrescarVisibles(); }
    });
    $("#usarAtajo", cuerpo).addEventListener("change", (e) => { guardar("usar_atajo", e.target.checked); pintar(); });
    const copiarPaso = async (texto, numero) => {
      const ok = await copiar(texto);
      aviso(ok ? `Comando ${numero} copiado. Pégalo en a-Shell y presiona Enter` : "No se pudo copiar", 4000);
    };
    $("#copiarScript", cuerpo).addEventListener("click", () => copiarPaso(`curl -L ${script} --create-dirs -o ~/Documents/musica/bajar.py`, 1));
    $("#copiarYtdlp", cuerpo).addEventListener("click", () => copiarPaso("pip install -U yt-dlp", 2));
    pintar();
  });
}

export function iniciarBuscar() {
  document.addEventListener("abrir-ajustes", abrirAjustes);
  document.addEventListener("abrir-pedidos", abrirPedidos);
  setInterval(() => {
    if (!document.hidden && sesion() && estado.pedidos.some((p) => p.datos.estado !== "error")) cargarPedidos().catch(() => {});
  }, 20000);
}
