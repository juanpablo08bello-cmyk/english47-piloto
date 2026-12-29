# ENGLISH47 3.0

Inglés para meseros: se aprende hablando. Web para iPhone y Android (se instala desde el navegador), con cuentas por invitación.

## Abrirla en este computador

Requiere Node.js 22.13 o superior.

```bash
npm install
npm --prefix app/web install
npm run compilar
npm run local
```

Abre `http://localhost:4747`. Usa una base propia (`data/nueva-local.db`), nunca la base en línea. La primera vez, el enlace para crear la cuenta de administración queda en `data/primer-administrador.txt`.

El micrófono del teléfono exige HTTPS: para probar en un iPhone hay que usar la dirección publicada, no la IP de la red de casa.

## Qué hay en cada carpeta

| Carpeta | Contenido |
|---|---|
| `app/server` | Servidor: reglas (`nucleo.js`), memoria (`memoria.js`), notas (`calificar.js`, `hablado.js`), quién escucha (`escucha.js`), rutas (`web.js`) |
| `app/web` | Pantallas (Svelte). `src/lib/micro.svelte.ts` es el micrófono y `src/lib/sonido.ts` todo lo que suena |
| `app/medios` | Voces grabadas y reconocedor de respaldo para el teléfono |
| `content` | Frases, lecciones, mesas y diccionario |
| `server` | Cuentas, base de datos y proveedores de voz compartidos |

## Quién revisa la voz

En orden, y si uno falla pasa al siguiente sin que el alumno lo note: Azure (mide pronunciación), Groq Whisper (dos modelos), Gemini y el propio teléfono (descarga unos 45 MB una vez). Todos menos Azure miden qué palabras se entendieron, no la pronunciación de cada sonido.

Las voces de la app están pregrabadas con Kokoro (libre) y no gastan ningún cupo. Tras añadir frases: `node app/scripts-voz.mjs` y `.voz-env/Scripts/python app/grabar-voces.py` (solo graba lo que falta).

## Pruebas

```bash
npm test                          # servidor
npm --prefix app/web run check    # tipos
npm --prefix app/web run e2e      # recorridos completos en Chrome y WebKit
```

## Voces y oído

**Hablar.** Todo lo que dice la app está grabado de antemano (`app/medios/voz`), así que hablar no gasta ninguna clave. `python app/grabar-gemini.py <voz>` regraba una voz con Gemini TTS (`guia`, `f1`, `f2`, `m1`, `m2`), comprobando cada frase; `--estado` dice cuánto falta y `--pasar <voz>` la pone en la app cuando está completa. El plan gratis da 10 grabaciones al día por modelo (unas 250 frases cada una).

**Escuchar.** `app/server/escucha.js` prueba en orden: Azure (el único que mide sonido por sonido), Whisper en Groq, Gemini Transcribe y Gemini. Si todos fallan o se quedan sin cupo, escucha el propio teléfono.

**Conversar.** En las mesas libres decide si la respuesta sirve un modelo de Groq y, si no puede, Gemini (`server/voice/juez.js`).

## Publicar

Una orden hace todo: `npm run publicar`. Solo publica lo que está en un commit y no termina hasta ver la versión nueva respondiendo en línea.

1. Pasa las pruebas del servidor, revisa el código, compila y pasa las pruebas de navegador.
2. Comprueba que ninguna clave del `.env` va dentro de los archivos (el repositorio de GitHub es público).
3. Sube a GitHub; Render instala la versión. Si no arranca, Render mantiene la anterior.
4. Revisa la web desde fuera: página, código, imágenes, voces, base y sesión. Si algo falla, vuelve sola a la versión anterior.
5. Los teléfonos se actualizan solos al abrir la app o al volver a ella, nunca a mitad de una práctica. La versión se ve al final de Ajustes.

Otras: `npm run publicar -- --estado` (qué hay en línea), `--volver` (deshace la última), `--simular` (todo menos subir), `--rapido` (sin pruebas de navegador).

**Base de datos.** El servidor aplica solo los cambios al arrancar. Para añadir uno, agrega un paso al final de `PASOS` en `app/server/base.js`; nunca edites uno ya publicado. Volver atrás no deshace la base, así que los cambios deben ser siempre compatibles con la versión anterior (agregar, no borrar). Necesita una sola vez el permiso de `app/server/permiso.sql` en el editor SQL de Supabase. GitHub guarda una copia diaria de la base.

