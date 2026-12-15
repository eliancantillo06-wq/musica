import { $, $$, ICONOS } from "./util.js";

const pilas = { inicio: [], online: [], buscar: [], biblioteca: [] };
const ICONO_PESTANA = { inicio: "inicio", online: "online", buscar: "guardar", biblioteca: "biblioteca" };
const pintores = {};
let actual = "inicio";

export const pestana = () => actual;
export const pantallaActual = () => pilas[actual].at(-1);

function mostrar(nombre) {
  pilas[nombre].forEach((p, i, todas) => p.classList.toggle("visible", i === todas.length - 1));
}

export function registrarRaiz(nombre, pintar) {
  pintores[nombre] = pintar;
  const raiz = document.createElement("div");
  raiz.className = "pantalla raiz";
  $(`#${nombre}`).append(raiz);
  pilas[nombre] = [raiz];
  pintar(raiz);
  mostrar(nombre);
}

export function refrescarRaiz(nombre) {
  const raiz = pilas[nombre]?.[0];
  if (raiz && pintores[nombre]) pintores[nombre](raiz);
}

export function refrescarVisibles() {
  Object.keys(pilas).forEach((nombre) => {
    pilas[nombre].forEach((p) => p.refrescar?.());
    refrescarRaiz(nombre);
  });
}

function pintarNav() {
  $$("nav [data-pestana]").forEach((b) => {
    const activo = b.dataset.pestana === actual;
    b.classList.toggle("activo", activo);
    const icono = b.dataset.pestana === "inicio" && activo ? "inicioLleno" : ICONO_PESTANA[b.dataset.pestana];
    $(".ico", b).innerHTML = ICONOS[icono];
  });
}

export function ir(nombre) {
  if (nombre === actual && pilas[nombre].length > 1) {
    pilas[nombre].splice(1).forEach((p) => p.remove());
    mostrar(nombre);
    window.scrollTo(0, 0);
    return;
  }
  const anterior = pantallaActual();
  if (anterior) anterior.dataset.scroll = window.scrollY;
  actual = nombre;
  $$(".pestana").forEach((s) => s.classList.toggle("activa", s.id === nombre));
  pintarNav();
  window.scrollTo(0, Number(pantallaActual()?.dataset.scroll || 0));
  window.dispatchEvent(new CustomEvent("pestana", { detail: nombre }));
}

export function abrirPantalla(montar) {
  const anterior = pantallaActual();
  anterior.dataset.scroll = window.scrollY;
  const pantalla = document.createElement("div");
  pantalla.className = "pantalla";
  $(`#${actual}`).append(pantalla);
  pilas[actual].push(pantalla);
  pantalla.refrescar = () => montar(pantalla);
  montar(pantalla);
  mostrar(actual);
  window.scrollTo(0, 0);
  return pantalla;
}

export function volver() {
  if (pilas[actual].length < 2) return;
  pilas[actual].pop().remove();
  mostrar(actual);
  window.scrollTo(0, Number(pantallaActual().dataset.scroll || 0));
}

export function iniciarNavegacion() {
  pintarNav();
  $$("nav [data-pestana]").forEach((b) => b.addEventListener("click", () => ir(b.dataset.pestana)));
  document.addEventListener("click", (e) => { if (e.target.closest("[data-volver]")) volver(); });
}

export function abrirHoja(montar) {
  const hoja = $("#hoja");
  const viejo = $(".hoja-cuerpo", hoja);
  const cuerpo = viejo.cloneNode(false);
  viejo.replaceWith(cuerpo);
  montar(cuerpo);
  hoja.classList.add("visible");
  hoja.setAttribute("aria-hidden", "false");
}

export function cerrarHoja() {
  const hoja = $("#hoja");
  hoja.classList.remove("visible");
  hoja.setAttribute("aria-hidden", "true");
  hoja.dispatchEvent(new Event("cerrada"));
}

document.addEventListener("click", (e) => {
  if (e.target.id === "hoja" || e.target.closest("[data-cerrar-hoja]")) cerrarHoja();
});
