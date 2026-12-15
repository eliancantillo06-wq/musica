import { $$ } from "./util.js";
import { bajarRango, sesion } from "./google.js";

const LADO = 300;
const MAXIMO_ETIQUETA = 1536 * 1024;
const urls = new Map();
const pendientes = new Map();
let base = null;

function abrirBase() {
  if (base) return base;
  base = new Promise((resolver) => {
    try {
      const pedido = indexedDB.open("musica", 1);
      pedido.onupgradeneeded = () => pedido.result.createObjectStore("portadas");
      pedido.onsuccess = () => resolver(pedido.result);
      pedido.onerror = () => resolver(null);
    } catch {
      resolver(null);
    }
  });
  return base;
}

async function leerRegistro(id) {
  const db = await abrirBase();
  if (!db) return undefined;
  return new Promise((resolver) => {
    const pedido = db.transaction("portadas").objectStore("portadas").get(id);
    pedido.onsuccess = () => resolver(pedido.result);
    pedido.onerror = () => resolver(undefined);
  });
}

async function escribirRegistro(id, valor) {
  const db = await abrirBase();
  if (!db) return;
  await new Promise((resolver) => {
    const tx = db.transaction("portadas", "readwrite");
    tx.objectStore("portadas").put(valor, id);
    tx.oncomplete = tx.onerror = () => resolver();
  });
}

const sincro = (b, i) => (b[i] & 0x7f) << 21 | (b[i + 1] & 0x7f) << 14 | (b[i + 2] & 0x7f) << 7 | (b[i + 3] & 0x7f);
const entero = (b, i) => (b[i] << 24 | b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3]) >>> 0;

export function leerApic(datos, version, banderas) {
  let i = banderas & 0x40 ? (version === 4 ? sincro(datos, 0) : 4 + entero(datos, 0)) : 0;
  while (i + 10 < datos.length) {
    const id = String.fromCharCode(datos[i], datos[i + 1], datos[i + 2], datos[i + 3]);
    if (!/^[A-Z0-9]{4}$/.test(id)) break;
    const largo = version === 4 ? sincro(datos, i + 4) : entero(datos, i + 4);
    if (id === "APIC") {
      const marco = datos.subarray(i + 10, Math.min(i + 10 + largo, datos.length));
      const codificacion = marco[0];
      let j = 1, tipo = "";
      while (j < marco.length && marco[j] !== 0) tipo += String.fromCharCode(marco[j++]);
      j += 2;
      if (codificacion === 1 || codificacion === 2) { while (j + 1 < marco.length && (marco[j] || marco[j + 1])) j += 2; j += 2; }
      else { while (j < marco.length && marco[j] !== 0) j++; j++; }
      return new Blob([marco.subarray(j)], { type: tipo.includes("/") ? tipo : "image/jpeg" });
    }
    i += 10 + largo;
  }
  return null;
}

async function reducir(imagen) {
  try {
    const mapa = await createImageBitmap(imagen);
    const escala = Math.min(1, LADO / Math.max(mapa.width, mapa.height));
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.round(mapa.width * escala);
    lienzo.height = Math.round(mapa.height * escala);
    lienzo.getContext("2d").drawImage(mapa, 0, 0, lienzo.width, lienzo.height);
    mapa.close?.();
    return await new Promise((resolver) => lienzo.toBlob((b) => resolver(b || imagen), "image/jpeg", 0.82));
  } catch {
    return null;
  }
}

async function portadaDeCabecera(cabecera, leerResto) {
  if (cabecera[0] !== 0x49 || cabecera[1] !== 0x44 || cabecera[2] !== 0x33) return null;
  const largo = Math.min(sincro(cabecera, 6), MAXIMO_ETIQUETA);
  const datos = await leerResto(largo);
  const imagen = leerApic(datos, cabecera[3], cabecera[5]);
  return imagen ? reducir(imagen) : null;
}

async function buscarEnDrive(id) {
  const cabecera = await bajarRango(id, 0, 9);
  return portadaDeCabecera(cabecera, (largo) => bajarRango(id, 10, 10 + largo - 1));
}

const activos = { n: 0, cola: [] };
function enCola(tarea) {
  return new Promise((resolver, rechazar) => {
    const correr = async () => {
      activos.n++;
      try { resolver(await tarea()); } catch (e) { rechazar(e); } finally {
        activos.n--;
        activos.cola.shift()?.();
      }
    };
    if (activos.n < 3) correr(); else activos.cola.push(correr);
  });
}

function recordar(id, blob) {
  const url = blob ? URL.createObjectURL(blob) : null;
  urls.set(id, url);
  return url;
}

export function portada(id) {
  if (urls.has(id)) return Promise.resolve(urls.get(id));
  if (pendientes.has(id)) return pendientes.get(id);
  const promesa = (async () => {
    const registro = await leerRegistro(id);
    if (registro !== undefined) return recordar(id, registro.blob || null);
    if (!sesion() || !navigator.onLine) return null;
    try {
      const blob = await enCola(() => buscarEnDrive(id));
      await escribirRegistro(id, { blob: blob || null });
      return recordar(id, blob);
    } catch {
      urls.set(id, null);
      return null;
    }
  })().finally(() => pendientes.delete(id));
  pendientes.set(id, promesa);
  return promesa;
}

export async function guardarPortadaDeBlob(id, archivo) {
  if (urls.get(id)) return urls.get(id);
  const registro = await leerRegistro(id);
  if (registro?.blob) return recordar(id, registro.blob);
  const cabecera = new Uint8Array(await archivo.slice(0, 10).arrayBuffer());
  const blob = await portadaDeCabecera(cabecera, async (largo) => new Uint8Array(await archivo.slice(10, 10 + largo).arrayBuffer())).catch(() => null);
  await escribirRegistro(id, { blob: blob || null });
  return recordar(id, blob);
}

const colores = new Map();
export async function colorDe(url) {
  if (!url) return null;
  if (colores.has(url)) return colores.get(url);
  try {
    const imagen = new Image();
    imagen.src = url;
    await imagen.decode();
    const lienzo = document.createElement("canvas");
    lienzo.width = lienzo.height = 12;
    const ctx = lienzo.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(imagen, 0, 0, 12, 12);
    const p = ctx.getImageData(0, 0, 12, 12).data;
    let r = 0, g = 0, b = 0, peso = 0;
    for (let i = 0; i < p.length; i += 4) {
      const max = Math.max(p[i], p[i + 1], p[i + 2]), min = Math.min(p[i], p[i + 1], p[i + 2]);
      const w = 1 + (max - min) / 32;
      r += p[i] * w; g += p[i + 1] * w; b += p[i + 2] * w; peso += w;
    }
    const tope = 150 / Math.max(r / peso, g / peso, b / peso, 1);
    const factor = Math.min(tope, 1);
    const color = [r, g, b].map((v) => Math.round((v / peso) * factor)).join(",");
    colores.set(url, color);
    return color;
  } catch {
    return null;
  }
}

function poner(tapa, url) {
  if (!url || tapa.querySelector("img")) return;
  const img = document.createElement("img");
  img.alt = "";
  img.src = url;
  tapa.append(img);
}

const observador = "IntersectionObserver" in window ? new IntersectionObserver((entradas) => {
  entradas.forEach((e) => {
    if (!e.isIntersecting) return;
    observador.unobserve(e.target);
    portada(e.target.dataset.portada).then((url) => poner(e.target, url));
  });
}, { rootMargin: "200px" }) : null;

export function observarPortadas(raiz = document) {
  $$("[data-portada]", raiz).forEach((tapa) => {
    if (tapa.querySelector("img")) return;
    const id = tapa.dataset.portada;
    if (urls.has(id)) return poner(tapa, urls.get(id));
    if (observador) observador.observe(tapa); else portada(id).then((url) => poner(tapa, url));
  });
}
