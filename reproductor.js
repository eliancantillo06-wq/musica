import { $, $$, esc, ICONOS, separar, artistasDe, tiempo, aviso } from "./util.js";
import { bajarArchivo, manejarError } from "./google.js";
import { esFavorita, alternarFavorita, contarReproduccion, agregarReciente, alCambiar } from "./datos.js";
import { guardarPortadaDeBlob, colorDe, observarPortadas } from "./portadas.js";
import { blobGuardado, estaGuardada, guardarSinInternet, quitarSinInternet, alCambiarGuardadas, progreso } from "./sininternet.js";
import { marcarSonando, filaCancion, tapaCancion, abrirColeccion } from "./vistas.js";
import { abrirHoja, cerrarHoja, ir, pestana } from "./navegacion.js";

const audio = $("#audio");
const MODOS = ["no", "todo", "una"];
let contexto = [];
let orden = [];
let posicion = -1;
let manual = [];
let origen = null;
let sonando = null;
let aleatorio = false;
let repetir = "no";
let urlAudio = null;
const precargado = { id: null, blob: null };

let externa = null;

export const actual = () => sonando;
export const fuenteExterna = () => externa;

export function usarFuenteExterna(fuente) {
  externa = fuente;
  if (!audio.paused) audio.pause();
  pintarExterna();
}

export function pintarExterna() {
  if (!externa) return;
  $("#mini .nombre").textContent = externa.titulo;
  $("#mini .artista").textContent = externa.artista;
  const portada = $("#mini .portada");
  portada.outerHTML = `<div class="tapa portada">${externa.imagen ? `<img alt="" src="${esc(externa.imagen)}">` : ICONOS.youtube}</div>`;
  $("#mini").style.setProperty("--color", "48,20,20");
  $("#mini .linea i").style.width = "0";
  $("#miniCorazon").classList.add("oculto");
  $("#mini").classList.add("visible");
  document.body.classList.add("sonando");
  pintarControles();
}

function armarOrden(inicio) {
  orden = contexto.map((_, i) => i);
  if (aleatorio) {
    orden = orden.filter((i) => i !== inicio);
    for (let i = orden.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [orden[i], orden[j]] = [orden[j], orden[i]];
    }
    orden.unshift(inicio);
    posicion = 0;
  } else {
    posicion = inicio;
  }
}

function siguientesDelContexto(cuantos = 50) {
  const resultado = [];
  for (let k = posicion + 1; k < orden.length && resultado.length < cuantos; k++) resultado.push(contexto[orden[k]]);
  if (repetir === "todo") for (let k = 0; k <= posicion && resultado.length < cuantos; k++) resultado.push(contexto[orden[k]]);
  return resultado;
}

const proxima = () => manual[0] || siguientesDelContexto(1)[0] || null;

export function reproducir(canciones, indice = 0, desde = null, mezclar = null) {
  if (!canciones?.length) return;
  contexto = [...canciones];
  origen = desde;
  if (mezclar !== null) aleatorio = mezclar;
  armarOrden(Math.max(0, Math.min(indice, contexto.length - 1)));
  pintarModos();
  if (origen && ["lista", "artista", "favoritas", "todas", "guardadas"].includes(origen.tipo)) agregarReciente(origen.tipo, origen.id);
  tocar(contexto[orden[posicion]]);
}

function textos(nombre, artista) {
  $$("#mini .nombre, #grande .nombre").forEach((e) => { e.textContent = nombre; });
  $$("#mini .artista, #grande .artista").forEach((e) => { e.textContent = artista; });
}

function ponerPortada(c, url) {
  $$("#mini .portada, #grande .portada").forEach((e) => {
    e.outerHTML = tapaCancion(c, "portada");
  });
  if (url) $$("#mini .portada, #grande .portada").forEach((e) => {
    const img = document.createElement("img");
    img.alt = "";
    img.src = url;
    e.append(img);
  });
}

function ponerColor(color) {
  [$("#mini"), $("#grande")].forEach((e) => e.style.setProperty("--color", color || "56,56,56"));
}

async function obtenerBlob(c) {
  if (precargado.id === c.id && precargado.blob) return precargado.blob;
  const guardado = await blobGuardado(c.id);
  if (guardado) return guardado;
  return bajarArchivo(c.id, (avance) => {
    if (sonando === c) $$("#mini .artista, #grande .artista").forEach((e) => { e.textContent = `Cargando ${Math.round(avance * 100)}%`; });
  });
}

async function tocar(c) {
  if (!c) return;
  if (externa) {
    externa.pausar();
    externa = null;
    $("#miniCorazon").classList.remove("oculto");
  }
  sonando = c;
  const { artista, titulo } = separar(c.nombre);
  textos(titulo, artista || "Cargando…");
  $("#desdeGrande").textContent = origen?.titulo || "Tu biblioteca";
  $("#mini").classList.add("visible");
  document.body.classList.add("sonando");
  marcarSonando(c.id);
  pintarCorazon();
  pintarGuardar();
  ponerPortada(c, null);
  let blob;
  try {
    blob = await obtenerBlob(c);
  } catch (error) {
    if (sonando !== c) return;
    aviso(manejarError(error));
    textos(titulo, "No se pudo cargar");
    return;
  }
  if (sonando !== c) return;
  textos(titulo, artista);
  if (urlAudio) URL.revokeObjectURL(urlAudio);
  urlAudio = URL.createObjectURL(blob);
  audio.src = urlAudio;
  audio.play().catch(() => {});
  contarReproduccion(c.id);
  agregarReciente("cancion", c.id);
  const urlPortada = await guardarPortadaDeBlob(c.id, blob).catch(() => null);
  if (sonando !== c) return;
  ponerPortada(c, urlPortada);
  ponerColor(await colorDe(urlPortada));
  if ("mediaSession" in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: titulo, artist: artista || "Música", album: origen?.titulo || "",
      artwork: urlPortada ? [{ src: urlPortada, sizes: "300x300", type: "image/jpeg" }] : [{ src: "icono-512.png", sizes: "512x512", type: "image/png" }],
    });
  }
  precargar();
}

async function precargar() {
  const siguiente = proxima();
  if (!siguiente || precargado.id === siguiente.id || estaGuardada(siguiente.id)) return;
  precargado.id = siguiente.id;
  precargado.blob = null;
  try {
    const blob = await bajarArchivo(siguiente.id);
    if (precargado.id === siguiente.id) precargado.blob = blob;
  } catch {
    precargado.id = null;
  }
}

export function alternar() {
  if (externa) return externa.alternar();
  if (!sonando) return;
  if (audio.paused) audio.play().catch(() => {}); else audio.pause();
}

export function mover(paso) {
  if (externa) return paso > 0 ? externa.siguiente() : externa.anterior();
  if (!sonando) return;
  if (paso < 0) {
    if (audio.currentTime > 3 || posicion <= 0) { audio.currentTime = 0; return; }
    posicion--;
    return tocar(contexto[orden[posicion]]);
  }
  if (manual.length) return tocar(manual.shift());
  if (posicion + 1 < orden.length) {
    posicion++;
    return tocar(contexto[orden[posicion]]);
  }
  if (repetir === "todo" && orden.length) {
    if (aleatorio) armarOrden(orden[0]); else posicion = 0;
    return tocar(contexto[orden[posicion]]);
  }
  audio.pause();
  audio.currentTime = 0;
}

export function reproducirDespues(c) {
  manual.unshift(c);
  aviso("Suena a continuación", 1600);
  precargar();
}

export function agregarACola(c) {
  manual.push(c);
  aviso("Agregada a la cola", 1600);
  precargar();
}

function pintarControles() {
  const icono = audio.paused ? ICONOS.play : ICONOS.pausa;
  $("#miniPlay").innerHTML = externa ? (externa.pausado() ? ICONOS.play : ICONOS.pausa) : icono;
  $("#grandePlay").innerHTML = icono;
}

function pintarCorazon() {
  const activo = sonando && esFavorita(sonando.id);
  [$("#miniCorazon"), $("#corazonGrande")].forEach((b) => {
    b.innerHTML = activo ? ICONOS.corazonLleno : ICONOS.corazon;
    b.classList.toggle("activo", Boolean(activo));
  });
}

function pintarGuardar() {
  const b = $("#guardarGrande");
  const guardada = sonando && estaGuardada(sonando.id);
  b.innerHTML = guardada ? ICONOS.guardado : progreso[sonando?.id] !== undefined ? ICONOS.reloj : ICONOS.guardar;
  b.classList.toggle("verde", Boolean(guardada));
}

function pintarModos() {
  $("#aleatorio").classList.toggle("activo", aleatorio);
  const b = $("#repetir");
  b.dataset.modo = repetir;
  b.classList.toggle("activo", repetir !== "no");
  b.innerHTML = ICONOS.repetir + (repetir === "una" ? '<span class="uno">1</span>' : "");
}

function abrirGrande() {
  $("#grande").classList.add("visible");
  $("#grande").setAttribute("aria-hidden", "false");
}

export function cerrarGrande() {
  $("#grande").classList.remove("visible");
  $("#grande").setAttribute("aria-hidden", "true");
  $("#grande").style.transform = "";
}

function abrirCola() {
  abrirHoja((cuerpo) => {
    const despues = siguientesDelContexto(40);
    const lista = [sonando, ...manual, ...despues].filter(Boolean);
    let html = `<div class="agarre"></div><div class="cola-titulo">Sonando ahora</div><div class="filas">${filaCancion(sonando, 0)}</div>`;
    if (manual.length) html += `<div class="cola-titulo">A continuación en tu cola</div><div class="filas">${manual.map((c, i) => filaCancion(c, 1 + i)).join("")}</div>`;
    if (despues.length) html += `<div class="cola-titulo">A continuación<small>De: ${esc(origen?.titulo || "Tu biblioteca")}</small></div><div class="filas">${despues.map((c, i) => filaCancion(c, 1 + manual.length + i)).join("")}</div>`;
    if (!manual.length && !despues.length) html += `<div class="cola-titulo">A continuación<small>No hay nada más en la cola</small></div>`;
    cuerpo.innerHTML = html;
    cuerpo.canciones = lista;
    cuerpo.alTocar = (indice) => {
      if (indice === 0) return;
      cerrarHoja();
      if (indice <= manual.length) {
        const [c] = manual.splice(indice - 1, 1);
        return tocar(c);
      }
      const salto = indice - manual.length;
      const destino = repetir === "todo" ? (posicion + salto) % orden.length : posicion + salto;
      posicion = destino;
      tocar(contexto[orden[posicion]]);
    };
    observarPortadas(cuerpo);
  });
}

function irAlArtista() {
  if (!sonando) return;
  const [artista] = artistasDe(sonando.nombre);
  if (!artista) return;
  cerrarGrande();
  if (pestana() === "buscar") ir("biblioteca");
  abrirColeccion({ tipo: "artista", id: artista });
}

audio.addEventListener("play", pintarControles);
audio.addEventListener("pause", pintarControles);
audio.addEventListener("ended", () => {
  if (repetir === "una") { audio.currentTime = 0; audio.play().catch(() => {}); } else mover(1);
});
audio.addEventListener("error", () => { if (sonando && audio.src) aviso("Esta canción no se pudo reproducir"); });
audio.addEventListener("timeupdate", () => {
  const avance = audio.duration ? audio.currentTime / audio.duration : 0;
  $("#mini .linea i").style.width = `${avance * 100}%`;
  if (!arrastrando) {
    $("#progreso").value = Math.round(avance * 1000);
    $("#progreso").style.setProperty("--avance", `${avance * 100}%`);
  }
  $("#actual").textContent = tiempo(audio.currentTime);
  $("#total").textContent = tiempo(audio.duration);
});

let arrastrando = false;
$("#progreso").addEventListener("input", () => {
  arrastrando = true;
  $("#progreso").style.setProperty("--avance", `${$("#progreso").value / 10}%`);
  $("#actual").textContent = tiempo(($("#progreso").value / 1000) * (audio.duration || 0));
});
$("#progreso").addEventListener("change", () => {
  if (audio.duration) audio.currentTime = ($("#progreso").value / 1000) * audio.duration;
  arrastrando = false;
});

let toqueInicio = null;
$("#grande").addEventListener("touchstart", (e) => { if (e.target.closest("input")) return; toqueInicio = e.touches[0].clientY; }, { passive: true });
$("#grande").addEventListener("touchmove", (e) => {
  if (toqueInicio === null) return;
  const dy = Math.max(0, e.touches[0].clientY - toqueInicio);
  $("#grande").style.transform = `translateY(${dy}px)`;
}, { passive: true });
$("#grande").addEventListener("touchend", (e) => {
  if (toqueInicio === null) return;
  const dy = e.changedTouches[0].clientY - toqueInicio;
  toqueInicio = null;
  if (dy > 120) cerrarGrande(); else $("#grande").style.transform = "";
});

export function iniciarReproductor() {
  pintarControles();
  pintarModos();
  $("#miniPlay").addEventListener("click", (e) => { e.stopPropagation(); alternar(); });
  $("#miniCorazon").addEventListener("click", (e) => { e.stopPropagation(); if (sonando) alternarFavorita(sonando.id); });
  $("#mini").addEventListener("click", () => (externa ? externa.abrir() : abrirGrande()));
  $("#cerrarGrande").addEventListener("click", cerrarGrande);
  $("#grandePlay").addEventListener("click", alternar);
  $("#siguiente").addEventListener("click", () => mover(1));
  $("#anterior").addEventListener("click", () => mover(-1));
  $("#corazonGrande").addEventListener("click", () => {
    if (!sonando) return;
    aviso(alternarFavorita(sonando.id) ? "Agregada a Canciones que te gustan" : "Quitada de Canciones que te gustan", 1600);
  });
  $("#aleatorio").addEventListener("click", () => {
    aleatorio = !aleatorio;
    if (sonando && contexto.length) {
      const indice = contexto.indexOf(sonando);
      if (indice >= 0) armarOrden(indice);
    }
    pintarModos();
    precargado.id = null;
    precargar();
  });
  $("#repetir").addEventListener("click", () => {
    repetir = MODOS[(MODOS.indexOf(repetir) + 1) % MODOS.length];
    pintarModos();
  });
  $("#abrirCola").addEventListener("click", abrirCola);
  $("#artistaGrande").addEventListener("click", irAlArtista);
  $("#menuGrande").addEventListener("click", () => sonando && document.dispatchEvent(new CustomEvent("menu-cancion", { detail: { id: sonando.id, origen } })));
  $("#guardarGrande").addEventListener("click", () => {
    if (!sonando) return;
    if (estaGuardada(sonando.id)) quitarSinInternet(sonando);
    else { aviso("Guardando para oír sin internet…"); guardarSinInternet(sonando, precargado.id === sonando.id ? precargado.blob : null); }
  });
  alCambiar(() => pintarCorazon());
  alCambiarGuardadas(() => pintarGuardar());
  document.addEventListener("reproducir", (e) => reproducir(e.detail.canciones, e.detail.indice, e.detail.origen, e.detail.aleatorio || null));
  if ("mediaSession" in navigator) {
    navigator.mediaSession.setActionHandler("play", alternar);
    navigator.mediaSession.setActionHandler("pause", alternar);
    navigator.mediaSession.setActionHandler("nexttrack", () => mover(1));
    navigator.mediaSession.setActionHandler("previoustrack", () => mover(-1));
    try { navigator.mediaSession.setActionHandler("seekto", (d) => { audio.currentTime = d.seekTime; }); } catch {}
  }
}
