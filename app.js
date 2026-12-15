import { $, ICONOS, pintarIconos, leer, aviso, separar } from "./util.js";
import { sesion, entrar, recibirRespuestaGoogle } from "./google.js";
import { iniciarNavegacion, registrarRaiz, refrescarVisibles, refrescarRaiz } from "./navegacion.js";
import { cargarCanciones, sincronizar, alCambiar, estado } from "./datos.js";
import { pintarBiblioteca, pintarInicio, bajarMarcadas } from "./vistas.js";
import { alCambiarGuardadas } from "./sininternet.js";
import { iniciarReproductor } from "./reproductor.js";
import { iniciarMenus } from "./menus.js";
import { pintarBuscar, iniciarBuscar, cargarPedidos } from "./buscar.js";
import { pintarOnline, iniciarOnline } from "./enlinea.js";
import { manejarError } from "./google.js";

function mostrarBandaSesion() {
  $("#bandaSesion").innerHTML = `<div class="banda">${ICONOS.reloj}<div>Tu sesión de Google se venció. Lo guardado sigue sonando.</div><button class="accion" id="reentrar">Entrar</button></div>`;
  $("#reentrar").addEventListener("click", entrar);
}

function iniciar() {
  recibirRespuestaGoogle();
  pintarIconos();
  if ("serviceWorker" in navigator && window.isSecureContext) navigator.serviceWorker.register("sw.js").catch(() => {});
  $("#botonEntrar").addEventListener("click", entrar);
  window.addEventListener("sesion-vencida", mostrarBandaSesion);

  const conSesion = Boolean(sesion());
  const conGuardadas = leer("sin_internet", []).length > 0;
  if (!conSesion && !conGuardadas) {
    $("#entrar").classList.remove("oculto");
    if (leer("ya_entro", false)) $("#notaEntrar").textContent = "Tu sesión se venció. Entra otra vez para seguir.";
    return;
  }
  $("#app").classList.remove("oculto");
  iniciarNavegacion();
  iniciarReproductor();
  iniciarMenus();
  iniciarBuscar();
  iniciarOnline();
  registrarRaiz("inicio", pintarInicio);
  registrarRaiz("online", pintarOnline);
  registrarRaiz("buscar", pintarBuscar);
  registrarRaiz("biblioteca", pintarBiblioteca);
  alCambiar((que) => {
    if (que === "conteos" || que === "recientes") return refrescarRaiz("inicio");
    refrescarVisibles();
    if (["listas", "favoritas", "canciones", "todo"].includes(que)) bajarMarcadas();
  });
  alCambiarGuardadas(() => refrescarVisibles());
  window.addEventListener("online", () => { refrescarVisibles(); bajarMarcadas(); });
  window.addEventListener("offline", refrescarVisibles);
  if (conSesion) actualizarTodo(); else mostrarBandaSesion();
  document.addEventListener("visibilitychange", () => { if (!document.hidden && sesion()) actualizarTodo(); });
}

async function actualizarTodo() {
  const antes = new Set(estado.canciones.map((c) => c.id));
  try {
    const lista = await cargarCanciones();
    const nuevas = antes.size ? (lista || []).filter((c) => !antes.has(c.id)) : [];
    if (nuevas.length === 1) aviso(`✓ ${separar(nuevas[0].nombre).titulo} ya está en tu biblioteca`, 3500);
    else if (nuevas.length > 1) aviso(`✓ ${nuevas.length} canciones nuevas en tu biblioteca`, 3500);
  } catch (error) {
    manejarError(error);
  }
  sincronizar().catch(manejarError);
  cargarPedidos().catch(() => {});
}

iniciar();
