import base64
import json
import os
import re
import sys
import urllib.error
import urllib.request

CARPETA = os.path.expanduser("~/Documents/musica")
TEMPORAL = os.path.join(CARPETA, "temporal")
SUBIDA = os.environ.get("MUSICA_SUBIDA", "https://www.googleapis.com/upload/drive/v3/files")

LIMPIEZA = [
    "--replace-in-metadata", "title",
    r"(?i)\s*[\(\[][^\)\]]*\b(official|oficial|video|v[ií]deo|videoclip|lyrics?|letra|audio|visuali[sz]er|hd|hq|4k|mv)\b[^\)\]]*[\)\]]",
    "",
    "--replace-in-metadata", "title", r"\s*\|.*$", "",
    "--replace-in-metadata", "title", r"\s{2,}", " ",
    "--parse-metadata", r"title:^(?P<artist>.+?)\s+[-–—]\s+(?P<title>.+)$",
]
PORTADA = [
    "--embed-thumbnail", "--convert-thumbnails", "jpg",
    "--ppa", "ThumbnailsConvertor+ffmpeg_o:-c:v mjpeg -qmin 1 -qscale:v 1 "
             "-vf crop=\"'if(gt(ih,iw),iw,ih)':'if(gt(iw,ih),ih,iw)'\"",
]
ERRORES = (
    (r"not a bot|confirm you.re not", "YouTube pidió verificación. Espera unos minutos y vuelve a intentar."),
    (r"private video", "El video es privado."),
    (r"unavailable|has been removed", "El video no está disponible."),
    (r"confirm your age|age.restricted", "El video tiene restricción de edad."),
    (r"getaddrinfo|urlopen error|timed out|network", "Sin conexión a internet."),
    (r"http error 401|invalid credentials", "La sesión de Google se venció. Abre la app de Música y vuelve a tocar el botón."),
)


def leer_pedido():
    if len(sys.argv) < 2:
        raise SystemExit("Abre este script desde la app de Música, no a mano.")
    dato = sys.argv[1].strip()
    dato += "=" * (-len(dato) % 4)
    return json.loads(base64.urlsafe_b64decode(dato).decode("utf-8"))


def traducir(error):
    texto = re.sub(r"\x1b\[[0-9;]*m", "", str(error))
    for patron, mensaje in ERRORES:
        if re.search(patron, texto, re.IGNORECASE):
            return mensaje
    return texto.replace("ERROR:", "").strip().splitlines()[0][:200] if texto.strip() else "Error desconocido"


def bajar(objetivo, con_portada):
    import yt_dlp

    argumentos = ["-x", "--audio-format", "mp3", "--audio-quality", "0", "--embed-metadata",
                  "--no-playlist", "--no-mtime", "--ignore-config"] + LIMPIEZA
    if con_portada:
        argumentos += PORTADA
    opciones = yt_dlp.parse_options(argumentos).ydl_opts
    opciones["outtmpl"]["default"] = os.path.join(TEMPORAL, "%(artist&{} - |)s%(title)s.%(ext)s")
    opciones["quiet"] = False
    opciones["noprogress"] = False
    with yt_dlp.YoutubeDL(opciones) as ydl:
        ydl.extract_info(objetivo, download=True)


def mp3_listos():
    return sorted(
        (os.path.join(TEMPORAL, n) for n in os.listdir(TEMPORAL) if n.lower().endswith(".mp3")),
        key=os.path.getmtime,
    )


def subir(ruta, token, carpeta):
    tamano = os.path.getsize(ruta)
    meta = json.dumps({"name": os.path.basename(ruta), "parents": [carpeta]}).encode("utf-8")
    inicio = urllib.request.Request(
        f"{SUBIDA}?uploadType=resumable&fields=id", data=meta, method="POST",
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json; charset=UTF-8",
            "X-Upload-Content-Type": "audio/mpeg",
            "X-Upload-Content-Length": str(tamano),
        },
    )
    with urllib.request.urlopen(inicio, timeout=60) as respuesta:
        destino = respuesta.headers["Location"]
    with open(ruta, "rb") as archivo:
        datos = archivo.read()
    envio = urllib.request.Request(destino, data=datos, method="PUT", headers={"Content-Type": "audio/mpeg", "Content-Length": str(tamano)})
    with urllib.request.urlopen(envio, timeout=300) as respuesta:
        return json.loads(respuesta.read().decode("utf-8")).get("id")


def principal():
    pedido = leer_pedido()
    objetivo = pedido["u"] if re.match(r"^https?://", pedido["u"]) else f"ytsearch1:{pedido['u']}"
    os.makedirs(TEMPORAL, exist_ok=True)
    for viejo in os.listdir(TEMPORAL):
        os.remove(os.path.join(TEMPORAL, viejo))

    print(f"\n♪ Bajando: {pedido.get('n') or pedido['u']}\n")
    try:
        bajar(objetivo, con_portada=True)
    except Exception as error:
        if not mp3_listos():
            print("\nNo se pudo poner la carátula, intentando sin ella…\n")
            try:
                bajar(objetivo, con_portada=False)
            except Exception as segundo:
                raise SystemExit("\n✗ " + traducir(segundo)) from None
        elif "thumbnail" not in str(error).lower():
            print("\nAviso: " + traducir(error))

    archivos = mp3_listos()
    if not archivos:
        raise SystemExit("\n✗ No se encontró la canción.")
    ruta = archivos[-1]
    print(f"\n☁ Subiendo a Google Drive: {os.path.basename(ruta)}")
    try:
        subir(ruta, pedido["t"], pedido["c"])
    except urllib.error.HTTPError as error:
        raise SystemExit("\n✗ " + (traducir("http error 401") if error.code == 401 else f"Google Drive respondió {error.code}.")) from None
    except Exception as error:
        raise SystemExit("\n✗ " + traducir(error)) from None
    os.remove(ruta)
    print(f"\n✓ Lista: {os.path.splitext(os.path.basename(ruta))[0]}")
    print("Ya está en tu biblioteca. Vuelve a la app de Música.\n")


if __name__ == "__main__":
    principal()
