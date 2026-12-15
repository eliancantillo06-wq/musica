import { $, $$, esc, ICONOS, separar, artistasDe, colorDeTexto, plural, vacio, normalizar, leer, tamano, aviso } from "./util.js";
import { sesion } from "./google.js";
import { estado, favoritas, lista, cancion, cancionesDe, crearLista, esFavorita, masEscuchadas, recienAgregadas } from "./datos.js";
import { observarPortadas, portada, colorDe } from "./portadas.js";
import { estaGuardada, idsGuardadas, progreso, coleccionMarcada, marcarColeccion, clavesMarcadas, guardarVarias, quitarVarias, espacioUsado } from "./sininternet.js";
import { abrirPantalla, pantallaActual, abrirHoja, cerrarHoja, ir } from "./navegacion.js";

let idSonando = null;
let chipBiblioteca = null;

const inicial = (texto) => esc((String(texto).match(/[\p{L}\p{N}]/u) || ["♪"])[0]);

export function tapaCancion(c, clase = "", nombre = "") {
  if (!c) return `<div class="tapa ${clase}">${ICONOS.nota}</div>`;
  const { artista, titulo } = separar(c.nombre);
  return `<div class="tapa ${clase}" data-portada="${esc(c.id)}" style="background:${colorDeTexto(nombre || artista || titulo)}"><span class="letra">${inicial(nombre || titulo)}</span></div>`;
}

function tapaMosaico(canciones, clase = "") {
  const unicas = canciones.slice(0, 4);
  if (unicas.length < 4) return unicas.length ? tapaCancion(unicas[0], clase) : `<div class="tapa ${clase}">${ICONOS.lista}</div>`;
  return `<div class="tapa mosaico ${clase}">${unicas.map((c) => `<div data-portada="${esc(c.id)}" style="background:${colorDeTexto(c.nombre)}"></div>`).join("")}</div>`;
}

const ESPECIALES = {
  favoritas: { titulo: "Canciones que te gustan", icono: "corazonLleno", color: "80,56,200" },
  todas: { titulo: "Todas las canciones", icono: "nota", color: "90,90,90" },
  guardadas: { titulo: "Sin internet", icono: "guardar", color: "20,110,60" },
};

export function artistas() {
  const mapa = new Map();
  estado.canciones.forEach((c) => artistasDe(c.nombre).forEach((a) => {
    const clave = a.toLowerCase();
    if (!mapa.has(clave)) mapa.set(clave, { nombre: a, canciones: [] });
    mapa.get(clave).canciones.push(c);
  }));
  return [...mapa.values()].sort((a, b) => b.canciones.length - a.canciones.length || a.nombre.localeCompare(b.nombre, "es"));
}

export function coleccion({ tipo, id }) {
  if (ESPECIALES[tipo]) {
    const canciones = tipo === "favoritas" ? favoritas()
      : tipo === "guardadas" ? cancionesDe(idsGuardadas())
      : [...estado.canciones].sort((a, b) => (b.creada || 0) - (a.creada || 0));
    return { tipo, id: tipo, ...ESPECIALES[tipo], canciones, tapa: (clase) => `<div class="tapa ${tipo} ${clase}">${ICONOS[ESPECIALES[tipo].icono]}</div>`, detalle: plural(canciones.length, "canción", "canciones") };
  }
  if (tipo === "lista") {
    const l = lista(id);
    if (!l) return null;
    const canciones = cancionesDe(l.canciones);
    return { tipo, id, titulo: l.nombre, canciones, tapa: (clase) => tapaMosaico(canciones, clase), detalle: `Lista · ${plural(canciones.length, "canción", "canciones")}` };
  }
  if (tipo === "artista") {
    const a = artistas().find((x) => x.nombre.toLowerCase() === String(id).toLowerCase());
    const canciones = a ? a.canciones : [];
    return { tipo, id, titulo: a?.nombre || id, canciones, redonda: true, tapa: (clase) => tapaCancion(canciones[0], `redonda ${clase}`, a?.nombre || id), detalle: `Artista · ${plural(canciones.length, "canción", "canciones")}` };
  }
  return null;
}

export function filaCancion(c, indice, { contexto = "" } = {}) {
  const { artista, titulo } = separar(c.nombre);
  const guardada = estaGuardada(c.id);
  const conexion = navigator.onLine && sesion();
  const clases = ["fila", idSonando === c.id ? "sonando" : "", !conexion && !guardada ? "apagada" : ""].join(" ");
  const marcas = [
    progreso[c.id] !== undefined ? `<span class="verde">${ICONOS.reloj}</span>` : guardada ? `<span class="verde">${ICONOS.guardado}</span>` : "",
    contexto !== "favoritas" && esFavorita(c.id) ? `<span class="verde">${ICONOS.corazonLleno}</span>` : "",
  ].join("");
  return `
    <div class="${clases}" data-cancion="${esc(c.id)}" data-indice="${indice}">
      ${tapaCancion(c)}
      <div class="info"><div class="titulo">${esc(titulo)}</div><div class="meta">${marcas}${esc(artista || c.ext || "")}</div></div>
      <button class="accion" data-menu="${esc(c.id)}" aria-label="Más opciones">${ICONOS.puntos}</button>
    </div>`;
}

export function filaColeccion(datos) {
  const meta = datos.tipo === "artista" ? "Artista" : datos.detalle;
  return `
    <div class="fila" data-abrir="${datos.tipo}" data-id="${esc(datos.id)}">
      ${datos.tapa("")}
      <div class="info"><div class="titulo">${esc(datos.titulo)}</div><div class="meta">${esc(meta)}</div></div>
    </div>`;
}

export function marcarSonando(id) {
  idSonando = id;
  $$(".fila[data-cancion]").forEach((f) => f.classList.toggle("sonando", f.dataset.cancion === id));
}

function montarCanciones(contenedor, canciones, origen) {
  contenedor.canciones = canciones;
  contenedor.origen = origen;
}

export function pintarBiblioteca(raiz) {
  const chips = [["listas", "Listas"], ["artistas", "Artistas"], ["guardadas", "Sin internet"]];
  let filas = "";
  if (chipBiblioteca === "artistas") {
    filas = artistas().map((a) => filaColeccion(coleccion({ tipo: "artista", id: a.nombre }))).join("");
  } else if (chipBiblioteca === "guardadas") {
    const canciones = cancionesDe(idsGuardadas());
    filas = canciones.length ? canciones.map((c, i) => filaCancion(c, i)).join("") : vacio("guardar", "Nada guardado aún", "En el menú ⋯ de una canción toca “Guardar sin internet”.");
    montarCanciones(raiz, canciones, { tipo: "guardadas", id: "guardadas", titulo: "Sin internet" });
    filas = `<div class="espacio-usado nota-buscar">${plural(canciones.length, "canción guardada", "canciones guardadas")} en tu iPhone</div>` + filas;
    espacioUsado().then((bytes) => {
      const nota = $(".espacio-usado", raiz);
      if (nota && bytes) nota.textContent = `${plural(canciones.length, "canción guardada", "canciones guardadas")} · ocupan ${tamano(bytes)} en tu iPhone`;
    });
  } else {
    const fijas = [coleccion({ tipo: "favoritas" }), ...(chipBiblioteca ? [] : [coleccion({ tipo: "todas" })])];
    const listas = estado.listas.map((l) => coleccion({ tipo: "lista", id: l.id })).filter(Boolean);
    const extra = chipBiblioteca ? [] : artistas().slice(0, 30).map((a) => coleccion({ tipo: "artista", id: a.nombre }));
    const pedidos = !chipBiblioteca && (estado.pedidos.length || leer("modo", "iphone") === "pc")
      ? `<div class="fila" data-abrir="pedidos"><div class="tapa pedidos">${ICONOS.pedidos}</div><div class="info"><div class="titulo">Pedidos al PC</div><div class="meta">${estado.pedidos.length ? plural(estado.pedidos.length, "pedido", "pedidos") : "Ninguno pendiente"}</div></div></div>` : "";
    filas = [...fijas, ...listas].map(filaColeccion).join("") + pedidos
      + `<div class="fila" data-accion="nueva-lista"><div class="tapa nueva">${ICONOS.mas}</div><div class="info"><div class="titulo">Nueva lista</div></div></div>`
      + extra.map(filaColeccion).join("");
  }
  raiz.innerHTML = `
    <div class="encabezado"><div class="avatar">${ICONOS.nota.replace("<svg", '<svg style="width:18px;height:18px"')}</div><h1>Tu biblioteca</h1>
      <button class="icono-btn" data-accion="nueva-lista" aria-label="Nueva lista">${ICONOS.mas}</button></div>
    <div class="chips">${chips.map(([k, t]) => `<button class="chip ${chipBiblioteca === k ? "activo" : ""}" data-chip="${k}">${t}</button>`).join("")}</div>
    <div class="filas">${filas}</div>`;
  observarPortadas(raiz);
}

const claveColeccion = (d) => `${d.tipo}:${d.id}`;

function botonDescarga(datos) {
  const marcada = coleccionMarcada(claveColeccion(datos));
  const faltan = datos.canciones.filter((c) => !estaGuardada(c.id)).length;
  const bajando = marcada && faltan > 0;
  return `<button class="icono-btn ${marcada ? "activo" : ""}" data-accion="descargar-coleccion" aria-label="${marcada ? "Quitar descargas" : "Bajar al iPhone"}">${marcada && !bajando ? ICONOS.guardado : bajando ? ICONOS.reloj : ICONOS.guardar}</button>`;
}

export function bajarMarcadas() {
  clavesMarcadas().forEach((clave) => {
    const [tipo, ...resto] = clave.split(":");
    const datos = coleccion({ tipo, id: resto.join(":") });
    if (datos) guardarVarias(datos.canciones);
  });
}

function quitarDescargas(datos) {
  abrirHoja((cuerpo) => {
    cuerpo.innerHTML = `<div class="agarre"></div><h2>¿Quitar las descargas?</h2>
      <div class="sub">“${esc(datos.titulo)}” deja de estar en tu iPhone. Las canciones siguen en tu Drive y puedes volver a bajarlas.</div>
      <div class="acciones-hoja"><button data-cerrar-hoja>Cancelar</button><button class="primario" id="confirmarQuitarDescargas">Quitar</button></div>`;
    $("#confirmarQuitarDescargas", cuerpo).addEventListener("click", async () => {
      marcarColeccion(claveColeccion(datos), false);
      const enOtras = new Set();
      clavesMarcadas().forEach((clave) => {
        const [tipo, ...resto] = clave.split(":");
        coleccion({ tipo, id: resto.join(":") })?.canciones.forEach((c) => enOtras.add(c.id));
      });
      await quitarVarias(datos.canciones.filter((c) => !enOtras.has(c.id)));
      cerrarHoja();
      aviso("Descargas quitadas", 1600);
    });
  });
}

function filasFiltradas(canciones, filtro, contexto) {
  const palabras = normalizar(filtro).split(" ").filter(Boolean);
  const visibles = palabras.length ? canciones.filter((c) => palabras.every((p) => normalizar(c.nombre).includes(p))) : canciones;
  return visibles.length ? visibles.map((c) => filaCancion(c, canciones.indexOf(c), { contexto })).join("") : vacio("buscar", "Nada coincide", "Prueba con otra palabra.");
}

function pintarColeccion(pantalla, ref) {
  const datos = coleccion(ref);
  if (!datos) {
    pantalla.innerHTML = `<div class="encabezado"><button class="icono-btn" data-volver>${ICONOS.atras}</button></div>${vacio("lista", "Esta lista ya no existe", "")}`;
    return;
  }
  const filtro = pantalla.filtro || "";
  const vacia = !datos.canciones.length;
  pantalla.innerHTML = `
    <div class="encabezado flotante"><button class="icono-btn fondo" data-volver aria-label="Atrás">${ICONOS.atras}</button><h1>${esc(datos.titulo)}</h1></div>
    <div class="portada-coleccion">${datos.tapa("")}<h2>${esc(datos.titulo)}</h2><div class="detalle">${esc(datos.detalle)}</div></div>
    <div class="botonera">
      ${vacia || datos.tipo === "guardadas" ? "" : botonDescarga(datos)}
      ${datos.tipo === "lista" ? `<button class="icono-btn" data-accion="menu-lista" aria-label="Opciones de la lista">${ICONOS.puntos}</button>` : ""}
      <span class="espacio"></span>
      ${vacia ? "" : `<button class="icono-btn ${pantalla.aleatorio ? "activo" : ""}" data-accion="aleatorio-coleccion" aria-label="Aleatorio">${ICONOS.aleatorio}</button>
      <button class="boton-play" data-accion="reproducir-coleccion" aria-label="Reproducir">${ICONOS.play}</button>`}
    </div>
    ${datos.tipo === "todas" ? `<label class="campo"><span>${ICONOS.buscar}</span><input type="search" data-filtro placeholder="Buscar en tus canciones" value="${esc(filtro)}" autocomplete="off" autocorrect="off" spellcheck="false"></label>` : ""}
    <div class="filas">${vacia
      ? vacio("nota", datos.tipo === "lista" ? "Agrega canciones" : "Todavía no hay nada", datos.tipo === "lista" ? "Toca ⋯ en cualquier canción y elige “Agregar a lista”." : "", `<button class="boton" data-accion="ir-buscar">Buscar canciones</button>`)
      : filasFiltradas(datos.canciones, filtro, datos.tipo)}</div>`;
  montarCanciones(pantalla, datos.canciones, { tipo: datos.tipo, id: datos.id, titulo: datos.titulo });
  observarPortadas(pantalla);
  const primera = datos.canciones[0];
  const fijar = (color) => $(".portada-coleccion", pantalla)?.style.setProperty("--color", color);
  if (ESPECIALES[datos.tipo]) fijar(datos.color);
  else if (primera) portada(primera.id).then(colorDe).then((color) => color && fijar(color));
}

export function abrirColeccion(ref) {
  return abrirPantalla((pantalla) => pintarColeccion(pantalla, ref));
}

export function pedirNombreLista(inicial = "", boton = "Crear") {
  return new Promise((resolver) => {
    let resuelto = false;
    const terminar = (valor) => { if (!resuelto) { resuelto = true; resolver(valor); } };
    $("#hoja").addEventListener("cerrada", () => terminar(null), { once: true });
    abrirHoja((cuerpo) => {
      cuerpo.innerHTML = `
        <div class="agarre"></div>
        <h2>${inicial ? "Cambiar nombre" : "Ponle nombre a tu lista"}</h2>
        <input class="campo-texto" id="nombreLista" maxlength="60" value="${esc(inicial)}" placeholder="Mi lista" autocomplete="off">
        <div class="acciones-hoja"><button data-cerrar-hoja>Cancelar</button><button class="primario" id="crearLista">${boton}</button></div>`;
      const entrada = $("#nombreLista", cuerpo);
      const aceptar = () => {
        const nombre = entrada.value.trim();
        if (!nombre) return entrada.focus();
        terminar(nombre);
        cerrarHoja();
      };
      $("#crearLista", cuerpo).addEventListener("click", aceptar);
      entrada.addEventListener("keydown", (e) => { if (e.key === "Enter") aceptar(); });
      setTimeout(() => entrada.focus(), 80);
    });
  });
}

export async function nuevaLista() {
  const nombre = await pedirNombreLista();
  return nombre ? crearLista(nombre) : null;
}

function saludo() {
  const h = new Date().getHours();
  return h >= 5 && h < 12 ? "Buenos días" : h >= 12 && h < 19 ? "Buenas tardes" : "Buenas noches";
}

function cajitaCancion(c, i) {
  const { artista, titulo } = separar(c.nombre);
  return `<button class="cajita" data-cancion="${esc(c.id)}" data-indice="${i}">${tapaCancion(c)}<b>${esc(titulo)}</b><small>${esc(artista || "Canción")}</small></button>`;
}

function cajitaColeccion(d) {
  return `<button class="cajita ${d.redonda ? "redonda" : ""}" data-abrir="${d.tipo}" data-id="${esc(d.id)}">${d.tapa("")}<b>${esc(d.titulo)}</b><small>${esc(d.tipo === "artista" ? "Artista" : d.detalle)}</small></button>`;
}

function seccionCanciones(clave, titulo, canciones) {
  if (!canciones.length) return "";
  return `<div class="titulo-seccion">${titulo}</div><div class="carrusel" data-seccion="${clave}">${canciones.map(cajitaCancion).join("")}</div>`;
}

function recientesRapidos() {
  const vistos = new Set();
  const items = [];
  for (const r of estado.recientes) {
    const clave = r.tipo + ":" + r.id;
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    if (r.tipo === "cancion") {
      const c = cancion(r.id);
      if (c) items.push({ cancion: c });
    } else {
      const d = coleccion({ tipo: r.tipo, id: r.id });
      if (d) items.push({ coleccion: d });
    }
    if (items.length === 6) break;
  }
  if (items.length < 6) {
    for (const d of [coleccion({ tipo: "favoritas" }), ...estado.listas.map((l) => coleccion({ tipo: "lista", id: l.id }))]) {
      if (items.length >= 6) break;
      if (d && !vistos.has(d.tipo + ":" + d.id)) items.push({ coleccion: d });
    }
  }
  return items;
}

export function pintarInicio(raiz) {
  if (!estado.canciones.length) {
    raiz.innerHTML = `<div class="encabezado"><h1>${saludo()}</h1><button class="icono-btn" data-accion="ajustes" aria-label="Cómo bajar">${ICONOS.ajustes}</button></div>
      ${vacio("nota", "Tu biblioteca está vacía", "Busca una canción y bájala. Aparece aquí cuando termine.", `<button class="boton" data-accion="ir-buscar">Buscar canciones</button>`)}`;
    return;
  }
  const enIphone = cancionesDe(idsGuardadas()).slice(0, 20);
  const sinRed = !navigator.onLine;
  const rapidos = recientesRapidos();
  const cancionesRapidas = rapidos.filter((r) => r.cancion).map((r) => r.cancion);
  const recientes = recienAgregadas(15);
  const escuchadas = masEscuchadas(15);
  const gustan = favoritas().slice(0, 15);
  const listas = estado.listas.map((l) => coleccion({ tipo: "lista", id: l.id })).filter(Boolean);
  const susArtistas = artistas().slice(0, 12).map((a) => coleccion({ tipo: "artista", id: a.nombre }));
  raiz.innerHTML = `
    <div class="encabezado"><h1>${saludo()}</h1><button class="icono-btn" data-accion="ajustes" aria-label="Cómo bajar">${ICONOS.ajustes}</button></div>
    ${sinRed ? `<div class="banda banda-offline">${ICONOS.guardado}<div><b>Sin internet.</b> Suena lo que tienes guardado en el iPhone (${enIphone.length}).</div></div>` : ""}
    ${sinRed ? seccionCanciones("en-iphone", "En tu iPhone", enIphone) : ""}
    <div class="rapidos">${rapidos.map((r) => r.cancion
      ? `<button class="rapido" data-cancion="${esc(r.cancion.id)}" data-indice="${cancionesRapidas.indexOf(r.cancion)}">${tapaCancion(r.cancion)}<span>${esc(separar(r.cancion.nombre).titulo)}</span></button>`
      : `<button class="rapido" data-abrir="${r.coleccion.tipo}" data-id="${esc(r.coleccion.id)}">${r.coleccion.tapa(r.coleccion.redonda ? "" : "")}<span>${esc(r.coleccion.titulo)}</span></button>`).join("")}</div>
    <button class="boton-mezcla" data-accion="mezcla">${ICONOS.aleatorio}<span>Mezcla de todo</span><small>${plural(estado.canciones.length, "canción", "canciones")}</small></button>
    ${sinRed ? "" : seccionCanciones("en-iphone", "En tu iPhone · sin internet", enIphone)}
    ${seccionCanciones("recientes", "Recién agregadas", recientes)}
    ${seccionCanciones("escuchadas", "Más escuchadas", escuchadas)}
    ${seccionCanciones("gustan", "Tus favoritas", gustan)}
    ${listas.length ? `<div class="titulo-seccion">Tus listas</div><div class="carrusel">${listas.map(cajitaColeccion).join("")}</div>` : ""}
    ${susArtistas.length ? `<div class="titulo-seccion">Tus artistas</div><div class="carrusel">${susArtistas.map(cajitaColeccion).join("")}</div>` : ""}
    <div style="height:18px"></div>`;
  $(".rapidos", raiz).canciones = cancionesRapidas;
  $(".rapidos", raiz).origen = { tipo: "inicio", id: "inicio", titulo: "Inicio" };
  [["en-iphone", enIphone, "En tu iPhone"], ["recientes", recientes, "Recién agregadas"], ["escuchadas", escuchadas, "Más escuchadas"], ["gustan", gustan, "Tus favoritas"]].forEach(([clave, canciones, titulo]) => {
    const fila = $(`[data-seccion="${clave}"]`, raiz);
    if (fila) { fila.canciones = canciones; fila.origen = { tipo: clave === "gustan" ? "favoritas" : "inicio", id: clave === "gustan" ? "favoritas" : clave, titulo }; }
  });
  observarPortadas(raiz);
}

function contenedorDe(elemento) {
  let e = elemento;
  while (e && !e.canciones && !e.alTocar) e = e.parentElement;
  return e;
}

function reproducirDesde(contenedor, indice, aleatorio = false) {
  const canciones = contenedor?.canciones;
  if (!canciones?.length) return;
  document.dispatchEvent(new CustomEvent("reproducir", { detail: { canciones, indice, origen: contenedor.origen, aleatorio } }));
}

document.addEventListener("click", async (e) => {
  const contenedor = e.target.closest(".pantalla, .hoja-cuerpo");
  const menu = e.target.closest("[data-menu]");
  if (menu) {
    document.dispatchEvent(new CustomEvent("menu-cancion", { detail: { id: menu.dataset.menu, origen: contenedor?.origen } }));
    return;
  }
  const chip = e.target.closest("[data-chip]");
  if (chip) {
    chipBiblioteca = chipBiblioteca === chip.dataset.chip ? null : chip.dataset.chip;
    pintarBiblioteca(chip.closest(".pantalla"));
    return;
  }
  const abrir = e.target.closest("[data-abrir]");
  if (abrir) {
    if (abrir.dataset.abrir === "pedidos") return document.dispatchEvent(new Event("abrir-pedidos"));
    abrirColeccion({ tipo: abrir.dataset.abrir, id: abrir.dataset.id });
    return;
  }
  const accion = e.target.closest("[data-accion]")?.dataset.accion;
  if (accion === "nueva-lista") {
    const l = await nuevaLista();
    if (l) { ir("biblioteca"); abrirColeccion({ tipo: "lista", id: l.id }); }
    return;
  }
  if (accion === "ir-buscar") return ir("buscar");
  if (accion === "mezcla") {
    const todas = estado.canciones;
    if (todas.length) document.dispatchEvent(new CustomEvent("reproducir", { detail: { canciones: todas, indice: Math.floor(Math.random() * todas.length), origen: { tipo: "todas", id: "todas", titulo: "Mezcla de todo" }, aleatorio: true } }));
    return;
  }
  if (accion === "ajustes") return document.dispatchEvent(new Event("abrir-ajustes"));
  if (accion === "reproducir-coleccion") return reproducirDesde(contenedor, contenedor.aleatorio ? Math.floor(Math.random() * contenedor.canciones.length) : 0, contenedor.aleatorio);
  if (accion === "aleatorio-coleccion") {
    contenedor.aleatorio = !contenedor.aleatorio;
    e.target.closest("[data-accion]").classList.toggle("activo", contenedor.aleatorio);
    return;
  }
  if (accion === "descargar-coleccion") {
    const datos = coleccion(contenedor.origen);
    if (!datos) return;
    if (coleccionMarcada(claveColeccion(datos))) return quitarDescargas(datos);
    marcarColeccion(claveColeccion(datos), true);
    const faltan = datos.canciones.filter((c) => !estaGuardada(c.id));
    aviso(faltan.length ? `Bajando ${plural(faltan.length, "canción", "canciones")} a tu iPhone…` : "Ya está todo en tu iPhone", 2200);
    guardarVarias(datos.canciones);
    return;
  }
  if (accion === "menu-lista") return document.dispatchEvent(new CustomEvent("menu-lista", { detail: { id: contenedor.origen.id } }));
  const fila = e.target.closest("[data-cancion][data-indice]");
  const dueno = fila && contenedorDe(fila);
  if (!dueno) return;
  if (dueno.alTocar) dueno.alTocar(Number(fila.dataset.indice));
  else reproducirDesde(dueno, Number(fila.dataset.indice));
});

document.addEventListener("input", (e) => {
  if (!e.target.matches("[data-filtro]")) return;
  const pantalla = e.target.closest(".pantalla");
  pantalla.filtro = e.target.value;
  $(".filas", pantalla).innerHTML = filasFiltradas(pantalla.canciones, pantalla.filtro, pantalla.origen?.tipo);
  observarPortadas(pantalla);
});

window.addEventListener("scroll", () => {
  const enc = pantallaActual()?.querySelector(".encabezado.flotante");
  enc?.classList.toggle("solido", window.scrollY > 200);
}, { passive: true });
