import { $, esc, ICONOS, separar, artistasDe, aviso } from "./util.js";
import { cancion, estado, lista, esFavorita, alternarFavorita, agregarALista, quitarDeLista, renombrarLista, borrarLista, crearLista } from "./datos.js";
import { estaGuardada, guardarSinInternet, quitarSinInternet } from "./sininternet.js";
import { tapaCancion, abrirColeccion, pedirNombreLista, coleccion } from "./vistas.js";
import { abrirHoja, cerrarHoja, ir, pestana, volver } from "./navegacion.js";
import { reproducirDespues, agregarACola, actual, cerrarGrande } from "./reproductor.js";
import { observarPortadas } from "./portadas.js";

const opcion = (clave, icono, texto, clase = "") => `<button class="opcion ${clase}" data-opcion="${clave}">${ICONOS[icono]}<span>${texto}</span></button>`;

function cabeza(tapa, titulo, sub) {
  return `<div class="agarre"></div><div class="hoja-cabeza">${tapa}<div><b>${esc(titulo)}</b><small>${esc(sub)}</small></div></div>`;
}

function elegirLista(c) {
  abrirHoja((cuerpo) => {
    cuerpo.innerHTML = `${cabeza(tapaCancion(c), "Agregar a lista", separar(c.nombre).titulo)}
      ${opcion("nueva", "mas", "Nueva lista", "verde")}
      ${estado.listas.map((l) => `<button class="opcion" data-lista="${esc(l.id)}">${ICONOS.lista}<span>${esc(l.nombre)}</span></button>`).join("")}`;
    cuerpo.addEventListener("click", async (e) => {
      const boton = e.target.closest("[data-lista], [data-opcion='nueva']");
      if (!boton) return;
      let destino = boton.dataset.lista ? lista(boton.dataset.lista) : null;
      if (!destino) {
        cerrarHoja();
        const nombre = await pedirNombreLista();
        if (!nombre) return;
        destino = crearLista(nombre);
      }
      const nueva = agregarALista(destino.id, c.id);
      cerrarHoja();
      aviso(nueva ? `Agregada a ${destino.nombre}` : `Ya estaba en ${destino.nombre}`, 1800);
    });
    observarPortadas(cuerpo);
  });
}

function irAArtista(nombre) {
  cerrarGrande();
  if (pestana() === "buscar") ir("biblioteca");
  abrirColeccion({ tipo: "artista", id: nombre });
}

export function abrirMenuCancion(id, origen) {
  const c = cancion(id);
  if (!c) return;
  const { artista, titulo } = separar(c.nombre);
  const artistas = artistasDe(c.nombre);
  const enLista = origen?.tipo === "lista" && lista(origen.id)?.canciones.includes(id);
  const favorita = esFavorita(id);
  const guardada = estaGuardada(id);
  abrirHoja((cuerpo) => {
    cuerpo.innerHTML = `${cabeza(tapaCancion(c), titulo, artista || c.ext)}
      ${opcion("gusta", favorita ? "corazonLleno" : "corazon", favorita ? "Quitar de Me gusta" : "Me gusta", favorita ? "verde" : "")}
      ${opcion("agregar-lista", "agregarLista", "Agregar a lista")}
      ${enLista ? opcion("quitar-lista", "quitar", "Quitar de esta lista") : ""}
      ${opcion("despues", "siguienteCola", "Reproducir a continuación")}
      ${opcion("cola", "cola", "Agregar a la cola")}
      ${opcion("guardar", guardada ? "guardado" : "guardar", guardada ? "Quitar de sin internet" : "Guardar sin internet", guardada ? "verde" : "")}
      ${artistas.map((a) => `<button class="opcion" data-opcion="artista" data-artista="${esc(a)}">${ICONOS.persona}<span>Ir a ${esc(a)}</span></button>`).join("")}`;
    observarPortadas(cuerpo);
    cuerpo.addEventListener("click", (e) => {
      const boton = e.target.closest("[data-opcion]");
      if (!boton) return;
      const que = boton.dataset.opcion;
      if (que === "agregar-lista") return elegirLista(c);
      cerrarHoja();
      if (que === "gusta") aviso(alternarFavorita(id) ? "Agregada a Canciones que te gustan" : "Quitada de Canciones que te gustan", 1600);
      if (que === "quitar-lista") { quitarDeLista(origen.id, id); aviso(`Quitada de ${lista(origen.id)?.nombre || "la lista"}`, 1600); }
      if (que === "despues" || que === "cola") {
        if (!actual()) document.dispatchEvent(new CustomEvent("reproducir", { detail: { canciones: [c], indice: 0, origen } }));
        else if (que === "despues") reproducirDespues(c);
        else agregarACola(c);
      }
      if (que === "guardar") {
        if (guardada) quitarSinInternet(c);
        else { aviso("Guardando para oír sin internet…"); guardarSinInternet(c); }
      }
      if (que === "artista") irAArtista(boton.dataset.artista);
    });
  });
}

function confirmarBorrado(l) {
  abrirHoja((cuerpo) => {
    cuerpo.innerHTML = `<div class="agarre"></div><h2>¿Borrar “${esc(l.nombre)}”?</h2>
      <div class="sub">Las canciones siguen en tu biblioteca; solo se borra la lista.</div>
      <div class="acciones-hoja"><button data-cerrar-hoja>Cancelar</button><button class="primario" id="confirmarBorrar" style="background:var(--error);color:#fff">Borrar</button></div>`;
    $("#confirmarBorrar", cuerpo).addEventListener("click", () => {
      borrarLista(l.id);
      cerrarHoja();
      volver();
      aviso("Lista borrada", 1600);
    });
  });
}

export function abrirMenuLista(id) {
  const l = lista(id);
  if (!l) return;
  const datos = coleccion({ tipo: "lista", id });
  abrirHoja((cuerpo) => {
    cuerpo.innerHTML = `${cabeza(datos.tapa(""), l.nombre, datos.detalle)}
      ${opcion("renombrar", "lapiz", "Cambiar nombre")}
      ${datos.canciones.length ? opcion("cola-lista", "cola", "Agregar todo a la cola") : ""}
      ${opcion("borrar", "basura", "Borrar lista", "peligro")}`;
    observarPortadas(cuerpo);
    cuerpo.addEventListener("click", async (e) => {
      const que = e.target.closest("[data-opcion]")?.dataset.opcion;
      if (!que) return;
      if (que === "borrar") return confirmarBorrado(l);
      cerrarHoja();
      if (que === "renombrar") {
        const nombre = await pedirNombreLista(l.nombre, "Guardar");
        if (nombre) renombrarLista(id, nombre);
      }
      if (que === "cola-lista") {
        if (!actual()) document.dispatchEvent(new CustomEvent("reproducir", { detail: { canciones: datos.canciones, indice: 0, origen: { tipo: "lista", id, titulo: l.nombre } } }));
        else { datos.canciones.forEach((c) => agregarACola(c)); aviso(`${datos.canciones.length} canciones a la cola`, 1600); }
      }
    });
  });
}

export function iniciarMenus() {
  document.addEventListener("menu-cancion", (e) => abrirMenuCancion(e.detail.id, e.detail.origen));
  document.addEventListener("menu-lista", (e) => abrirMenuLista(e.detail.id));
}
