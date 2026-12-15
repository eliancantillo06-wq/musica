import { $, esc, ICONOS, leer, guardar, aviso, vacio, esLink } from "./util.js";
import { buscarEnYoutube, mensajeYoutube, bajar, enBiblioteca, yaLaTengo } from "./buscar.js";
import { filaCancion, filaColeccion, coleccion } from "./vistas.js";
import { usarFuenteExterna, pintarExterna, fuenteExterna } from "./reproductor.js";
import { ir, pestana } from "./navegacion.js";
import { observarPortadas } from "./portadas.js";

const ESTADO = { TERMINO: 0, SONANDO: 1, PAUSA: 2 };
let raizOnline = null;
let resultados = [];
let ultimaBusqueda = "";
let buscando = false;
let cola = [];
let indice = -1;
let jugador = null;
let listo = null;
let estadoVideo = -1;

const panel = () => $("#panelOnline");
const actualOnline = () => cola[indice] || null;
const recientes = () => leer("recientes_online", []);

function recordar(r) {
  guardar("recientes_online", [r, ...recientes().filter((x) => x.id !== r.id)].slice(0, 20));
}

function cargarApi() {
  if (listo) return listo;
  listo = new Promise((resolver) => {
    if (window.YT?.Player) return resolver();
    const anterior = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { anterior?.(); resolver(); };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => { listo = null; resolver(); };
    document.head.append(script);
  }).then(() => new Promise((resolver) => {
    if (!window.YT?.Player) return resolver(null);
    jugador = new YT.Player("videoOnline", {
      width: "100%", height: "100%",
      playerVars: { playsinline: 1, rel: 0, modestbranding: 1, autoplay: 1 },
      events: {
        onReady: () => resolver(jugador),
        onStateChange: (e) => cambioDeEstado(e.data),
        onError: () => {
          aviso("Este video no deja reproducirse aquí. Paso al siguiente.", 2600);
          siguiente();
        },
      },
    });
  }));
  return listo;
}

const fuente = {
  titulo: "", artista: "", imagen: "",
  pausado: () => estadoVideo !== ESTADO.SONANDO,
  alternar: () => alternar(),
  pausar: () => jugador?.pauseVideo?.(),
  siguiente: () => siguiente(),
  anterior: () => anterior(),
  abrir: () => ir("online"),
};

function cambioDeEstado(nuevo) {
  estadoVideo = nuevo;
  pintarPanel();
  if (fuenteExterna() === fuente) pintarExterna();
  if (nuevo === ESTADO.SONANDO && fuenteExterna() !== fuente) usarFuenteExterna(fuente);
  if (nuevo === ESTADO.TERMINO) siguiente();
}

async function tocar(i) {
  const r = cola[i];
  if (!r) return;
  indice = i;
  fuente.titulo = r.titulo;
  fuente.artista = r.canal;
  fuente.imagen = r.miniatura;
  recordar(r);
  panel().classList.add("visible");
  acomodarPanel();
  usarFuenteExterna(fuente);
  pintarPanel();
  const j = jugador || await cargarApi();
  if (!j) {
    aviso("No se pudo cargar el reproductor de YouTube. Revisa tu internet.");
    return;
  }
  j.loadVideoById(r.id);
  if ("mediaSession" in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: r.titulo, artist: r.canal, artwork: [{ src: r.miniatura, sizes: "320x180", type: "image/jpeg" }] });
  }
}

function alternar() {
  if (!jugador || indice < 0) return;
  if (estadoVideo === ESTADO.SONANDO) jugador.pauseVideo(); else jugador.playVideo();
}

function siguiente() {
  if (indice + 1 < cola.length) tocar(indice + 1);
}

function anterior() {
  if (indice > 0) tocar(indice - 1);
}

function cerrar() {
  jugador?.stopVideo?.();
  estadoVideo = -1;
  panel().classList.remove("visible");
  acomodarPanel();
}

function pintarPanel() {
  const r = actualOnline();
  if (!r) return;
  $(".titulo-online", panel()).textContent = r.titulo;
  $(".canal-online", panel()).textContent = r.canal;
  $("#onlinePlay").innerHTML = estadoVideo === ESTADO.SONANDO ? ICONOS.pausa : ICONOS.play;
  document.querySelectorAll("#online .fila[data-online]").forEach((f) => {
    f.classList.toggle("sonando", cola === resultados && Number(f.dataset.online) === indice);
  });
}

function acomodarPanel() {
  const enOnline = pestana() === "online";
  const visible = panel().classList.contains("visible");
  panel().classList.toggle("fuera", !enOnline);
  document.body.classList.toggle("con-panel", enOnline && visible);
  if (enOnline && visible) document.body.style.setProperty("--alto-panel", `${panel().offsetHeight}px`);
}

function filaResultado(r, i, atributo) {
  return `
    <div class="fila" ${atributo}="${atributo === "data-online" ? i : esc(r.id)}" data-i="${i}">
      <img class="mini" src="${esc(r.miniatura)}" loading="lazy" alt="">
      <div class="info"><div class="titulo">${esc(r.titulo)}</div><div class="meta">${esc([r.canal, r.duracion].filter(Boolean).join(" · "))}</div>
        ${yaLaTengo(r.titulo) ? '<span class="insignia">Ya la tienes</span>' : ""}</div>
      <button class="accion verde" data-guardar-online="${i}" aria-label="Bajar">${ICONOS.guardar}</button>
    </div>`;
}

function pintarCuerpo() {
  if (!raizOnline) return;
  const cuerpo = $("#cuerpoOnline", raizOnline);
  const texto = $("#qOnline", raizOnline).value.trim();
  $(".limpiar", raizOnline).classList.toggle("oculto", !texto);
  const nota = `<div class="nota-buscar">Suena directo de YouTube, sin bajar nada. Se pausa si bloqueas la pantalla; para eso bájala con ↓.</div>`;
  if (!texto) {
    const lista = recientes();
    cuerpo.innerHTML = nota + (lista.length
      ? `<div class="titulo-seccion">Escuchado online</div><div class="filas">${lista.map((r, i) => filaResultado(r, i, "data-online-reciente")).join("")}</div>`
      : vacio("online", "Escucha lo que quieras", "Busca una canción o un artista y presiona Buscar. Suena al instante, sin descargar."));
    return;
  }
  const propio = enBiblioteca(texto);
  let html = nota;
  if (propio.artistas.length || propio.canciones.length) {
    html += `<div class="titulo-seccion">En tu biblioteca</div><div class="filas" data-seccion="biblioteca">
      ${propio.artistas.map((a) => filaColeccion(coleccion({ tipo: "artista", id: a.nombre }))).join("")}
      ${propio.canciones.map((c, i) => filaCancion(c, i)).join("")}</div>`;
  }
  if (ultimaBusqueda === texto && !buscando) {
    html += resultados.length
      ? `<div class="titulo-seccion">En YouTube</div><div class="filas">${resultados.map((r, i) => filaResultado(r, i, "data-online")).join("")}</div>`
      : vacio("buscar", "Sin resultados", "Prueba con otras palabras.");
  } else if (!buscando) {
    html += `<button class="boton-yt" data-accion-online="buscar">Buscar “${esc(texto)}” en YouTube</button>`;
  }
  cuerpo.innerHTML = html;
  const seccion = $("[data-seccion='biblioteca']", cuerpo);
  if (seccion) { seccion.canciones = propio.canciones; seccion.origen = { tipo: "buscar", id: texto, titulo: `Búsqueda: ${texto}` }; }
  observarPortadas(cuerpo);
  pintarPanel();
}

async function buscar(texto) {
  texto = texto.trim();
  if (!texto) return;
  if (esLink(texto)) {
    const id = (texto.match(/(?:v=|youtu\.be\/|shorts\/)([\w-]{11})/) || [])[1];
    if (!id) return aviso("Ese link no parece de YouTube");
    cola = [{ id, titulo: "Video de YouTube", canal: "YouTube", miniatura: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` }];
    return tocar(0);
  }
  ultimaBusqueda = texto;
  buscando = true;
  $("#cargaOnline").classList.add("activa");
  pintarCuerpo();
  try {
    resultados = await buscarEnYoutube(texto);
  } catch (error) {
    resultados = [];
    aviso(mensajeYoutube(error), 4000);
  } finally {
    buscando = false;
    $("#cargaOnline").classList.remove("activa");
    pintarCuerpo();
  }
}

export function pintarOnline(raiz) {
  raizOnline = raiz;
  if (!$("#qOnline", raiz)) {
    raiz.innerHTML = `
      <div class="encabezado simple"><h1>Online</h1></div>
      <label class="campo"><span>${ICONOS.buscar}</span>
        <input id="qOnline" type="search" enterkeyhint="search" placeholder="¿Qué quieres escuchar?" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false">
        <button class="limpiar oculto" type="button" aria-label="Borrar">${ICONOS.cerrar}</button></label>
      <div class="carga" id="cargaOnline"></div>
      <div id="cuerpoOnline"></div>`;
    const q = $("#qOnline", raiz);
    q.addEventListener("input", pintarCuerpo);
    q.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      q.blur();
      buscar(q.value);
    });
    $(".limpiar", raiz).addEventListener("click", (e) => { e.preventDefault(); q.value = ""; pintarCuerpo(); q.focus(); });
    raiz.addEventListener("click", (e) => {
      const guardarBoton = e.target.closest("[data-guardar-online]");
      if (guardarBoton) {
        const fila = guardarBoton.closest(".fila");
        const lista = fila.hasAttribute("data-online-reciente") ? recientes() : resultados;
        const r = lista[Number(guardarBoton.dataset.guardarOnline)];
        if (r) bajar(`https://www.youtube.com/watch?v=${r.id}`, r.titulo, r);
        return;
      }
      if (e.target.closest("[data-accion-online='buscar']")) return buscar(q.value);
      const fila = e.target.closest("[data-online], [data-online-reciente]");
      if (!fila) return;
      cola = fila.hasAttribute("data-online-reciente") ? recientes() : resultados;
      tocar(Number(fila.dataset.i));
    });
  }
  pintarCuerpo();
}

export function iniciarOnline() {
  $("#onlinePlay").addEventListener("click", alternar);
  $("#onlineSiguiente").addEventListener("click", siguiente);
  $("#onlineAnterior").addEventListener("click", anterior);
  $("#onlineCerrar").addEventListener("click", cerrar);
  $("#onlineGuardar").addEventListener("click", () => {
    const r = actualOnline();
    if (r) bajar(`https://www.youtube.com/watch?v=${r.id}`, r.titulo, r);
  });
  window.addEventListener("pestana", (e) => {
    acomodarPanel();
    if (e.detail === "online" && navigator.onLine) cargarApi();
  });
  window.addEventListener("resize", acomodarPanel);
}
