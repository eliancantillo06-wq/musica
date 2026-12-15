import { leer, guardar, aviso } from "./util.js";
import { bajarArchivo, manejarError } from "./google.js";

const CACHE = "canciones-v1";
const eventos = new EventTarget();
let guardadas = new Set(leer("sin_internet", []));
export const progreso = {};

const clave = (id) => new Request(`${location.pathname.replace(/index\.html$/, "")}sin-internet/${id}`);
const avisar = (id) => eventos.dispatchEvent(new CustomEvent("cambio", { detail: id }));

export const alCambiarGuardadas = (fn) => eventos.addEventListener("cambio", (e) => fn(e.detail));
export const estaGuardada = (id) => guardadas.has(id);
export const idsGuardadas = () => [...guardadas];

export async function blobGuardado(id) {
  if (!("caches" in window) || !guardadas.has(id)) return null;
  const r = await (await caches.open(CACHE)).match(clave(id));
  return r ? r.blob() : null;
}

export async function guardarSinInternet(cancion, blobYaBajado) {
  if (!cancion || guardadas.has(cancion.id) || progreso[cancion.id] !== undefined) return;
  progreso[cancion.id] = 0;
  avisar(cancion.id);
  try {
    const blob = blobYaBajado || await bajarArchivo(cancion.id, (avance) => { progreso[cancion.id] = avance; avisar(cancion.id); });
    await (await caches.open(CACHE)).put(clave(cancion.id), new Response(blob, { headers: { "Content-Type": blob.type || "audio/mpeg" } }));
    guardadas.add(cancion.id);
    guardar("sin_internet", [...guardadas]);
    if (navigator.storage?.persist) navigator.storage.persist();
  } catch (error) {
    aviso(manejarError(error));
  } finally {
    delete progreso[cancion.id];
    avisar(cancion.id);
  }
}

export async function quitarSinInternet(cancion) {
  if (!cancion) return;
  await (await caches.open(CACHE)).delete(clave(cancion.id));
  guardadas.delete(cancion.id);
  guardar("sin_internet", [...guardadas]);
  avisar(cancion.id);
  aviso("Ya no ocupa espacio en el iPhone");
}
