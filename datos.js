import { leer, guardar } from "./util.js";
import { sesion, listarCanciones, leerArchivoJson, escribirArchivoJson, SesionVencida } from "./google.js";

const ARCHIVO = "_app-musica.json";
const CLAVE = "datos_musica";
const ESPERA_SUBIDA = 4000;
const eventos = new EventTarget();

function limpiar(d) {
  const datos = d && typeof d === "object" ? d : {};
  return {
    cambiado: Number(datos.cambiado) || 0,
    favoritas: Array.isArray(datos.favoritas) ? datos.favoritas.filter((x) => typeof x === "string") : [],
    listas: Array.isArray(datos.listas) ? datos.listas.filter((l) => l && l.id && l.nombre).map((l) => ({
      id: String(l.id), nombre: String(l.nombre), canciones: Array.isArray(l.canciones) ? l.canciones.map(String) : [], cambiada: Number(l.cambiada) || 0,
    })) : [],
    conteos: datos.conteos && typeof datos.conteos === "object" ? datos.conteos : {},
    recientes: Array.isArray(datos.recientes) ? datos.recientes.filter((r) => r && r.tipo && r.id) : [],
  };
}

const local = limpiar(leer(CLAVE, null));
export const estado = {
  canciones: leer("biblioteca", []),
  favoritas: new Set(local.favoritas),
  listas: local.listas,
  conteos: local.conteos,
  recientes: local.recientes,
  cambiado: local.cambiado,
  pedidos: [],
};

export function ponerPedidos(lista) {
  const igual = JSON.stringify(lista) === JSON.stringify(estado.pedidos);
  estado.pedidos = lista;
  if (!igual) avisar("pedidos");
}

const porId = () => new Map(estado.canciones.map((c) => [c.id, c]));
let indice = porId();

const paraGuardar = () => ({
  cambiado: estado.cambiado, favoritas: [...estado.favoritas], listas: estado.listas, conteos: estado.conteos, recientes: estado.recientes,
});

export function alCambiar(fn) {
  eventos.addEventListener("cambio", (e) => fn(e.detail));
}

function avisar(que) {
  eventos.dispatchEvent(new CustomEvent("cambio", { detail: que }));
}

let tareaSubida = null;
function marcarCambio(que) {
  estado.cambiado = Date.now();
  guardar(CLAVE, paraGuardar());
  avisar(que);
  clearTimeout(tareaSubida);
  tareaSubida = setTimeout(subir, ESPERA_SUBIDA);
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden || !tareaSubida) return;
  clearTimeout(tareaSubida);
  subir();
});

async function subir() {
  tareaSubida = null;
  if (!sesion()) return;
  try {
    await escribirArchivoJson(ARCHIVO, paraGuardar());
  } catch (error) {
    if (!(error instanceof SesionVencida)) tareaSubida = setTimeout(subir, 30000);
  }
}

function adoptar(remoto) {
  estado.favoritas = new Set(remoto.favoritas);
  estado.listas = remoto.listas;
  estado.conteos = remoto.conteos;
  estado.recientes = remoto.recientes;
  estado.cambiado = remoto.cambiado;
  guardar(CLAVE, paraGuardar());
  avisar("todo");
}

export async function sincronizar() {
  if (!sesion()) return;
  const crudo = await leerArchivoJson(ARCHIVO).catch(() => null);
  const remoto = crudo ? limpiar(crudo) : null;
  if (remoto && remoto.cambiado > estado.cambiado) adoptar(remoto);
  else if (estado.cambiado > (remoto?.cambiado || 0)) subir();
}

export async function cargarCanciones() {
  const lista = await listarCanciones();
  estado.canciones = lista || [];
  indice = porId();
  guardar("biblioteca", estado.canciones);
  avisar("canciones");
  return lista;
}

export const cancion = (id) => indice.get(id);
export const cancionesDe = (ids) => ids.map((id) => indice.get(id)).filter(Boolean);

export const esFavorita = (id) => estado.favoritas.has(id);
export function alternarFavorita(id) {
  if (estado.favoritas.has(id)) estado.favoritas.delete(id); else estado.favoritas.add(id);
  marcarCambio("favoritas");
  return estado.favoritas.has(id);
}
export const favoritas = () => cancionesDe([...estado.favoritas].reverse());

export const lista = (id) => estado.listas.find((l) => l.id === id);
export function crearLista(nombre) {
  const nueva = { id: "l" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), nombre: nombre.trim(), canciones: [], cambiada: Date.now() };
  estado.listas.unshift(nueva);
  marcarCambio("listas");
  return nueva;
}
export function renombrarLista(id, nombre) {
  const l = lista(id);
  if (!l || !nombre.trim()) return;
  l.nombre = nombre.trim();
  l.cambiada = Date.now();
  marcarCambio("listas");
}
export function borrarLista(id) {
  estado.listas = estado.listas.filter((l) => l.id !== id);
  estado.recientes = estado.recientes.filter((r) => !(r.tipo === "lista" && r.id === id));
  marcarCambio("listas");
}
export function agregarALista(listaId, cancionId) {
  const l = lista(listaId);
  if (!l) return false;
  if (l.canciones.includes(cancionId)) return false;
  l.canciones.push(cancionId);
  l.cambiada = Date.now();
  estado.listas = [l, ...estado.listas.filter((x) => x !== l)];
  marcarCambio("listas");
  return true;
}
export function quitarDeLista(listaId, cancionId) {
  const l = lista(listaId);
  if (!l) return;
  l.canciones = l.canciones.filter((x) => x !== cancionId);
  l.cambiada = Date.now();
  marcarCambio("listas");
}

export function contarReproduccion(id) {
  estado.conteos[id] = (estado.conteos[id] || 0) + 1;
  marcarCambio("conteos");
}
export function agregarReciente(tipo, id) {
  estado.recientes = [{ tipo, id, cuando: Date.now() }, ...estado.recientes.filter((r) => !(r.tipo === tipo && r.id === id))].slice(0, 30);
  marcarCambio("recientes");
}
export const masEscuchadas = (n = 20) => cancionesDe(Object.entries(estado.conteos).sort((a, b) => b[1] - a[1]).map(([id]) => id)).slice(0, n);
export const recienAgregadas = (n = 20) => [...estado.canciones].sort((a, b) => (b.creada || 0) - (a.creada || 0)).slice(0, n);
