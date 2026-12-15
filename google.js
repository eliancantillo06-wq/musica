import { leer, guardar, aviso } from "./util.js";

export const CONFIG = window.CONFIG || {};
const ALCANCES = "https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/youtube.readonly";
export const DRIVE = "https://www.googleapis.com/drive/v3";
export const SUBIDA = "https://www.googleapis.com/upload/drive/v3";
export const YOUTUBE = "https://www.googleapis.com/youtube/v3";
const REDIRECCION = location.origin + location.pathname.replace(/index\.html$/, "");

export class SesionVencida extends Error {}

export function sesion() {
  const s = leer("sesion", null);
  return s && s.expira > Date.now() + 60000 ? s : null;
}

export function entrar() {
  if (!CONFIG.clienteGoogle || CONFIG.clienteGoogle.startsWith("PEGA_")) {
    aviso("Falta poner el ID de cliente de Google en config.js");
    return;
  }
  const estado = crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2);
  localStorage.setItem("estado_oauth", estado);
  const parametros = new URLSearchParams({
    client_id: CONFIG.clienteGoogle, redirect_uri: REDIRECCION, response_type: "token",
    scope: ALCANCES, include_granted_scopes: "true", state: estado,
  });
  location.href = "https://accounts.google.com/o/oauth2/v2/auth?" + parametros;
}

export function recibirRespuestaGoogle() {
  if (!/access_token=|error=/.test(location.hash)) return;
  const p = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, "", location.pathname + location.search);
  if (p.get("error")) {
    setTimeout(() => aviso(p.get("error") === "access_denied" ? "No diste permiso. Vuelve a intentarlo." : "No se pudo entrar: " + p.get("error")), 300);
    return;
  }
  if (p.get("state") !== localStorage.getItem("estado_oauth")) return;
  localStorage.removeItem("estado_oauth");
  guardar("sesion", {
    token: p.get("access_token"),
    expira: Date.now() + Number(p.get("expires_in") || 3600) * 1000,
    youtube: (p.get("scope") || "").includes("youtube"),
  });
  guardar("ya_entro", true);
}

export async function google(url, opciones = {}) {
  const s = sesion();
  if (!s) throw new SesionVencida();
  let respuesta;
  try {
    respuesta = await fetch(url, { ...opciones, headers: { ...(opciones.headers || {}), Authorization: "Bearer " + s.token } });
  } catch {
    throw new Error("Sin conexión a internet");
  }
  if (respuesta.status === 401) {
    localStorage.removeItem("sesion");
    throw new SesionVencida();
  }
  if (!respuesta.ok) {
    const cuerpo = await respuesta.json().catch(() => ({}));
    const error = new Error(cuerpo.error?.message || `Error ${respuesta.status}`);
    error.razon = cuerpo.error?.errors?.[0]?.reason || cuerpo.error?.status || "";
    error.estado = respuesta.status;
    throw error;
  }
  return respuesta;
}

export const json = async (url, opciones) => (await google(url, opciones)).json();

export function manejarError(error) {
  if (error instanceof SesionVencida) {
    window.dispatchEvent(new Event("sesion-vencida"));
    return "Tu sesión de Google se venció.";
  }
  return error.message;
}

const comillas = (t) => t.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

export async function buscarCarpeta(nombre, padre, crear) {
  const clave = `carpeta:${padre || "root"}:${nombre}`;
  const guardada = leer(clave, null);
  if (guardada) return guardada;
  const consulta = `name='${comillas(nombre)}' and mimeType='application/vnd.google-apps.folder' and trashed=false and '${padre || "root"}' in parents`;
  const r = await json(`${DRIVE}/files?` + new URLSearchParams({ q: consulta, fields: "files(id)", pageSize: 5 }));
  let id = r.files?.[0]?.id;
  if (!id && crear) {
    const nueva = await json(`${DRIVE}/files?fields=id`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: nombre, mimeType: "application/vnd.google-apps.folder", parents: [padre || "root"] }),
    });
    id = nueva.id;
  }
  if (id) guardar(clave, id);
  return id || null;
}

export const carpetaMusica = (crear = false) => buscarCarpeta(CONFIG.carpeta, null, crear);

export async function listarCanciones() {
  const carpeta = await carpetaMusica();
  if (!carpeta) return null;
  const archivos = [];
  let pagina = "";
  do {
    const p = new URLSearchParams({
      q: `'${carpeta}' in parents and trashed=false and mimeType contains 'audio/'`,
      fields: "nextPageToken,files(id,name,size,createdTime,mimeType)", pageSize: 1000, orderBy: "createdTime desc",
    });
    if (pagina) p.set("pageToken", pagina);
    const r = await json(`${DRIVE}/files?${p}`);
    archivos.push(...(r.files || []));
    pagina = r.nextPageToken;
  } while (pagina);
  return archivos.map((f) => ({
    id: f.id, nombre: f.name.replace(/\.[^.]+$/, ""), ext: (f.name.split(".").pop() || "").toUpperCase(),
    tamano: Number(f.size || 0), tipo: f.mimeType, creada: Date.parse(f.createdTime || "") || 0,
  }));
}

export async function bajarArchivo(id, alAvanzar) {
  const respuesta = await google(`${DRIVE}/files/${id}?alt=media`);
  const total = Number(respuesta.headers.get("Content-Length") || 0);
  if (!respuesta.body || !total || !alAvanzar) return respuesta.blob();
  const lector = respuesta.body.getReader();
  const partes = [];
  let recibido = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    partes.push(value);
    recibido += value.length;
    alAvanzar(recibido / total);
  }
  return new Blob(partes, { type: respuesta.headers.get("Content-Type") || "audio/mpeg" });
}

export async function bajarRango(id, desde, hasta) {
  const respuesta = await google(`${DRIVE}/files/${id}?alt=media`, { headers: { Range: `bytes=${desde}-${hasta}` } });
  return new Uint8Array(await respuesta.arrayBuffer());
}

async function idArchivo(nombre, carpeta) {
  const clave = `archivo:${carpeta}:${nombre}`;
  const guardado = leer(clave, null);
  if (guardado) return guardado;
  const r = await json(`${DRIVE}/files?` + new URLSearchParams({
    q: `name='${comillas(nombre)}' and '${carpeta}' in parents and trashed=false`, fields: "files(id)", pageSize: 1,
  }));
  const id = r.files?.[0]?.id || null;
  if (id) guardar(clave, id);
  return id;
}

export async function leerArchivoJson(nombre) {
  const carpeta = await carpetaMusica();
  if (!carpeta) return null;
  const id = await idArchivo(nombre, carpeta);
  if (!id) return null;
  try {
    const texto = await (await google(`${DRIVE}/files/${id}?alt=media`)).text();
    const datos = JSON.parse(texto);
    return datos && typeof datos === "object" ? datos : null;
  } catch (error) {
    if (error instanceof SesionVencida) throw error;
    if (error.estado === 404) localStorage.removeItem(`archivo:${carpeta}:${nombre}`);
    return null;
  }
}

export async function escribirArchivoJson(nombre, datos) {
  const carpeta = await carpetaMusica(true);
  const id = await idArchivo(nombre, carpeta);
  const cuerpo = JSON.stringify(datos);
  if (id) {
    try {
      await google(`${SUBIDA}/files/${id}?uploadType=media`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: cuerpo });
      return id;
    } catch (error) {
      if (error.estado !== 404) throw error;
      localStorage.removeItem(`archivo:${carpeta}:${nombre}`);
    }
  }
  const limite = "limite" + Date.now();
  const meta = { name: nombre, parents: [carpeta], mimeType: "application/json" };
  const multipart = `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${limite}\r\nContent-Type: application/json\r\n\r\n${cuerpo}\r\n--${limite}--`;
  const r = await json(`${SUBIDA}/files?uploadType=multipart&fields=id`, {
    method: "POST", headers: { "Content-Type": `multipart/related; boundary=${limite}` }, body: multipart,
  });
  guardar(`archivo:${carpeta}:${nombre}`, r.id);
  return r.id;
}
