export const $ = (s, raiz = document) => raiz.querySelector(s);
export const $$ = (s, raiz = document) => [...raiz.querySelectorAll(s)];

export const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const decodificar = (t) => { const a = document.createElement("textarea"); a.innerHTML = t; return a.value; };
export const esLink = (t) => /^(https?:\/\/|www\.)/i.test(t);
export const leer = (clave, defecto) => { try { return JSON.parse(localStorage.getItem(clave)) ?? defecto; } catch { return defecto; } };
export const guardar = (clave, valor) => localStorage.setItem(clave, JSON.stringify(valor));
export const tiempo = (s) => !isFinite(s) ? "0:00" : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export const tamano = (b) => b > 1048576 ? `${(b / 1048576).toFixed(1).replace(".", ",")} MB` : `${Math.round(b / 1024)} KB`;
export const normalizar = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/[\(\[][^\)\]]*[\)\]]/g, " ").replace(/\|.*$/, " ").replace(/[^a-z0-9]+/g, " ").trim();
export const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

export function separar(nombre) {
  const partes = String(nombre).split(/\s+[-–—]\s+/);
  return partes.length > 1 ? { artista: partes[0].trim(), titulo: partes.slice(1).join(" - ").trim() } : { artista: "", titulo: String(nombre).trim() };
}

export function artistasDe(nombre) {
  const { artista } = separar(nombre);
  if (!artista) return [];
  return [...new Set(artista.split(/\s*,\s*|\s+&\s+|\s+(?:feat\.?|ft\.?|x)\s+/i).map((a) => a.trim()).filter(Boolean))];
}

export function aviso(texto, ms = 2800) {
  const caja = $("#aviso");
  caja.textContent = texto;
  caja.classList.add("visible");
  clearTimeout(aviso.tarea);
  aviso.tarea = setTimeout(() => caja.classList.remove("visible"), ms);
}

const trazo = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const relleno = (d) => `<svg viewBox="0 0 24 24" fill="currentColor">${d}</svg>`;

export const ICONOS = {
  inicio: trazo('<path d="M3.5 10.5 12 3.5l8.5 7V20a1 1 0 0 1-1 1H15v-6h-6v6H4.5a1 1 0 0 1-1-1z"/>'),
  inicioLleno: relleno('<path d="M12.6 2.7a1 1 0 0 0-1.2 0l-8.5 7a1 1 0 0 0-.4.8V20a2 2 0 0 0 2 2H9a1 1 0 0 0 1-1v-5h4v5a1 1 0 0 0 1 1h4.5a2 2 0 0 0 2-2v-9.5a1 1 0 0 0-.4-.8z"/>'),
  buscar: trazo('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/>'),
  online: trazo('<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="5" height="7" rx="2"/><rect x="16" y="14" width="5" height="7" rx="2"/>'),
  youtube: relleno('<path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2C2 8.8 2 12 2 12s0 3.2.4 4.8a2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8c.4-1.6.4-4.8.4-4.8s0-3.2-.4-4.8zM10 15V9l5.2 3z"/>'),
  biblioteca: trazo('<path d="M4 3.5v17M9 3.5v17"/><path d="m13.5 4.3 3.2-.8 4 16.2-3.2.8z"/>'),
  nota: trazo('<path d="M9 18V5.5l11-2V16"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>'),
  persona: trazo('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
  lista: trazo('<path d="M4 6h11M4 11h11M4 16h7"/><circle cx="17.5" cy="17" r="2.5"/><path d="M20 17V8.5l2-.5"/>'),
  corazon: trazo('<path d="M12 20.5s-8-4.7-8-11a4.6 4.6 0 0 1 8-3.1 4.6 4.6 0 0 1 8 3.1c0 6.3-8 11-8 11z"/>'),
  corazonLleno: relleno('<path d="M12 21.4c-.2 0-.4 0-.5-.1C11.1 21 3 16.2 3 9.5a5.6 5.6 0 0 1 9-4.4 5.6 5.6 0 0 1 9 4.4c0 6.7-8.1 11.5-8.5 11.8-.1.1-.3.1-.5.1z"/>'),
  guardar: trazo('<path d="M12 4v10M8 10.5l4 4 4-4"/><path d="M4.5 19.5h15"/>'),
  guardado: relleno('<circle cx="12" cy="12" r="10"/><path d="M12 6.5v7.5M8.8 11l3.2 3.2 3.2-3.2" stroke="#000" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'),
  listo: trazo('<path d="m5 12.5 4.5 4.5L19 7"/>'),
  nube: trazo('<path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 10.5a3.75 3.75 0 0 1-.75 7.5z"/>'),
  cerrar: trazo('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>'),
  refrescar: trazo('<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v5h-5"/>'),
  reloj: trazo('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
  abajo: trazo('<path d="m6 9 6 6 6-6"/>'),
  atras: trazo('<path d="m15 5-7 7 7 7"/>'),
  mas: trazo('<path d="M12 5v14M5 12h14"/>'),
  puntos: relleno('<circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/>'),
  play: relleno('<path d="M7 4.8v14.4c0 .8.9 1.3 1.6.9l11.3-7.2a1 1 0 0 0 0-1.8L8.6 3.9C7.9 3.5 7 4 7 4.8z"/>'),
  pausa: relleno('<rect x="6" y="4.5" width="4.2" height="15" rx="1.3"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.3"/>'),
  siguiente: relleno('<path d="M4.5 6v12c0 .7.8 1.2 1.4.8L14 13.2V18h2.5V6H14v4.8L5.9 5.2c-.6-.4-1.4.1-1.4.8z"/><rect x="17.5" y="6" width="2.5" height="12" rx="1"/>'),
  anterior: relleno('<path d="M19.5 6v12c0 .7-.8 1.2-1.4.8L10 13.2V18H7.5V6H10v4.8l8.1-5.6c.6-.4 1.4.1 1.4.8z"/><rect x="4" y="6" width="2.5" height="12" rx="1"/>'),
  aleatorio: trazo('<path d="M16 4h4v4M4 20 20 4M20 16v4h-4M15 15l5 5M4 4l5 5"/>'),
  repetir: trazo('<path d="M17 2.5 20.5 6 17 9.5"/><path d="M3.5 11.5V10a4 4 0 0 1 4-4h13"/><path d="M7 21.5 3.5 18 7 14.5"/><path d="M20.5 12.5V14a4 4 0 0 1-4 4h-13"/>'),
  cola: trazo('<path d="M4 6h16M4 11h16M4 16h9"/><path d="m16 14 4 2.5-4 2.5z" fill="currentColor"/>'),
  siguienteCola: trazo('<path d="M4 6h12M4 11h12M4 16h6"/><path d="M17 13v7M13.5 16.5h7"/>'),
  agregarLista: trazo('<path d="M4 6h11M4 11h11M4 16h7"/><path d="M18 13v7M14.5 16.5h7"/>'),
  quitar: trazo('<circle cx="12" cy="12" r="8.5"/><path d="M8 12h8"/>'),
  ajustes: trazo('<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2.2"/><circle cx="10" cy="17" r="2.2"/>'),
  alerta: trazo('<path d="M12 8v5M12 16.5v.5"/><path d="M10.3 3.9 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>'),
  lapiz: trazo('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>'),
  basura: trazo('<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/>'),
  pedidos: trazo('<path d="M12 3v12M7.5 10.5 12 15l4.5-4.5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>'),
  sonando: relleno('<rect x="4" y="10" width="3" height="10" rx="1"><animate attributeName="height" values="10;4;10" dur=".9s" repeatCount="indefinite"/><animate attributeName="y" values="10;16;10" dur=".9s" repeatCount="indefinite"/></rect><rect x="10.5" y="5" width="3" height="15" rx="1"><animate attributeName="height" values="15;6;15" dur=".7s" repeatCount="indefinite"/><animate attributeName="y" values="5;14;5" dur=".7s" repeatCount="indefinite"/></rect><rect x="17" y="8" width="3" height="12" rx="1"><animate attributeName="height" values="12;5;12" dur="1.1s" repeatCount="indefinite"/><animate attributeName="y" values="8;15;8" dur="1.1s" repeatCount="indefinite"/></rect>'),
};

export function pintarIconos(raiz = document) {
  $$("[data-icono]", raiz).forEach((e) => { e.innerHTML = ICONOS[e.dataset.icono] || ""; });
}

export function vacio(icono, titulo, texto, boton = "") {
  return `<div class="vacio"><div class="circulo">${ICONOS[icono]}</div><h3>${esc(titulo)}</h3><div>${texto}</div>${boton}</div>`;
}

export function colorDeTexto(texto) {
  let h = 0;
  for (const c of String(texto)) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `hsl(${h} 45% 32%)`;
}
