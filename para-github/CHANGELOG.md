# Registro de cambios

## 3.0.0 (29/12/2026): app nueva

### Rediseño completo
- **Personajes 3D**: 8 personajes con 12 looks y 12 fondos, y 24 clientes distintos que cambian de cara (normal, feliz, duda) según cómo respondes.
- **8 colores a elegir en Ajustes** (Atardecer, Neón, Jardín, Caribe, Cafetal, Gala, Algodón y Mercado), cada uno en claro y oscuro y con su propio escenario. Contraste comprobado en los 16. Se generan con `app/web/scripts/temas.mjs`.
- **Hoy** con escenario y personaje, la siguiente tarea en grande y la racha en una sola línea (el calendario se abre al tocarla). **Ruta** como camino con una maqueta por unidad. **Yo** con insignias. **Ranking** con podio.
- **Tienda** con probador: todo se prueba antes de comprar, oferta semanal real y rarezas.
- **120 dibujos** de comida y objetos en 413 frases y en el diccionario (`app/server/imagenes.js`).

### Oído y voces
- Un oído más (Gemini Transcribe) para cuando Groq agote su cupo, y el silencio total ya no se confunde con una frase.
- Herramienta para regrabar todas las voces con Gemini TTS, comprobando cada frase.

### Actualizaciones
- `npm run publicar` prueba, sube, comprueba la web en línea y vuelve atrás sola si algo falla. La base se actualiza al arrancar y los teléfonos se ponen al día solos.

### Base

- **Pantallas nuevas desde cero**: Hoy (tu turno), Ruta, Mesas, Frases y Yo. Sin animales: ahora hay personas que puedes vestir con tus propinas.
- **Todo se hace hablando**: lecciones, frases de cada día, repaso y mesas sin fin en cinco locales.
- **Frases de cada día**: las mismas durante 7 días; si olvidas una, esa vuelve al día 1. Lo aprendido entra además en un repaso cada vez más espaciado.
- **Micrófono**: nivel en vivo, corte automático al callar, reapertura si iPhone entrega silencio, mensajes que dicen qué tocar y siempre una salida.
- **Nunca se queda sin oído**: Azure → Groq → Gemini → el propio teléfono.
- **Voces grabadas** para todas las frases, con la voz según el personaje.
- Precios, horas y cantidades («$40», «7:30») cuentan igual que dichos en palabras.
- Las 708 frases de vocabulario tienen ahora su traducción completa.

## 2.0.7 (17/11/2026): Conversar y Frases ya revisan tu voz

- **Causa real del «No pudimos revisar tu voz»**: en Conversar/Frases el servidor no sabía qué frase evaluar (`speechTarget` no manejaba `conv`) y respondía 404 a CADA grabación. Ahora la referencia sale del plan de hoy. Prueba nueva en `test/conversacion.test.js`.
- La voz grabada se sube a un nivel normal antes de enviarla (iPhone la graba muy baja) y se graba un respaldo con MediaRecorder por si el audio crudo llega mudo.
- Si falla la red o el proveedor, se reintenta una vez solo; y el error muestra un código corto, por ejemplo «(404 not_found)», para poder diagnosticarlo. El servidor registra los errores de Azure (`[voz] proveedor ...`).

## 2.0.6 (17/11/2026): micrófono y audio en iPhone/Safari

- **Micrófono**: ya no se graba con MediaRecorder (en Safari fallaba el formato, el decodificador o llegaban trozos vacíos). Se captura el audio crudo con Web Audio y se arma el WAV 16 kHz que pide el servidor (`web/src/lib/pcm.ts`); no hay nada que decodificar.
- Un «mute» corto de iOS (suena un efecto, cambia la ruta de audio) ya no muestra «se desconectó el micrófono»: solo cuenta si dura más de 1,5 s, y si pasa en los primeros 6 s se reabre solo.
- El pitido de inicio suena antes de abrir el micro y el de fin después de cortarlo; el ruido de fondo se mide sin el pitido.
- Safari que decía «bloqueado» con el permiso ya arreglado: ahora se vuelve a intentar de verdad.
- Ocultar la página un instante (aviso de permiso, centro de control) ya no corta la grabación: 600 ms de margen.
- **Audio**: el micrófono se suelta antes de que suene cualquier voz (iOS bajaba el volumen de todo y a veces cortaba la pista), y la sesión de audio pasa a «play-and-record» al grabar y «playback» al soltar (`navigator.audioSession`, bug WebKit 236219).
- Un solo `AudioContext` y un solo reproductor para toda la app (efectos, «Tu voz», voz del cliente y Aprender/Repasar). Antes Aprender usaba otro reproductor sin desbloquear.
- El desbloqueo de audio fallaba en iPhone: el silencio era un `data:` que la CSP del servidor bloquea, y se hacía en `pointerdown`/`touchstart`, que iOS no cuenta como gesto de audio. Ahora es un blob y se hace en `touchend`/`click`.
- Voz del cliente con más volumen: a velocidad normal pasa por Web Audio con ganancia extra y limitador; el modo lento sigue con `<audio>` para no cambiar el tono.

## Sin versión (16/11/2026)

Diccionario de ~3.100 palabras por temas y niveles, 223 escenas de Mesas, 16 unidades, 48 packs de Conversación, importador de cartas (foto, PDF, link, QR) y sección «Ceviches by Divino Miami Beach» con su carta real. Ver docs/reforma/43-divino-y-contenido.md.

## Sin publicar: Mesas 2.0 en el servidor

- **Turno y Servicio libre** (`POST /api/mesas/generar { modo }`). El Turno es una noche de 3 a 5 mesas con reseña final; solo sus mesas cuentan para la meta diaria, el nivel y la racha. El Servicio libre es infinito, con propina de curva decreciente y tope diario (60), y no suma racha.
- **5 locales** con carta y vocabulario propios (Café, Brunch, Steakhouse, Rooftop, Hotel), desbloqueo por mesas atendidas.
- **Dificultad y tipo de cliente** en Servicio libre (turista, ejecutivo, vip, familia, influencer).
- **Comanda en vivo** en cada respuesta de turno, con la orden comprobada por `server/order.js` al confirmar.
- **Menú propio** (hasta 60 platos, formulario o CSV pegado) y migración nueva `002-menus.sql` (PostgreSQL, versión 2) / esquema SQLite v4. **No aplicada a producción: hacer `pg_dump` antes.**
- Contrato completo en `docs/reforma/31-api-mesas.md`.

## 1.3.0

- Rediseño y repaso de todas las secciones:
  - Aprender palabras: **Temas** pasa a ser una pestaña de colores (arriba del Diccionario VIP) con su propia página y su avance; el juego vuelve a esa página.
  - Arreglo: los temas con guion (Para armar frases) no abrían su juego.
  - Barra de arriba: siempre cabe en 320 px (el XP completo se ve al tocarla; las monedas grandes se abrevian, 12,3k).
  - Ranking: sin podio de «1, 1, 1» cuando nadie ha sumado; mensaje para ser el primero. Los empates se ven bien en el podio.
  - Pulido general: botones con profundidad, opciones de juego con borde, tarjetas de resultado definidas y avisos más cortos.

- Jurado GRATIS para revisar frases: Groq (gpt-oss-120b, JSON estricto) y Google Gemini (3.5 Flash-Lite; los 2.5 ya no se dan a cuentas nuevas) califican a la vez y se promedia; si uno falla o llega a su límite gratuito, decide el otro; si caen los dos, deciden las reglas. Sin tarjeta. Escala: error claro (<85) máx. 3★, dos errores (<70) máx. 2★. Si empatan en si cumple la consigna, desempatan las reglas; con promedio ≥ 90 un solo juez exigente no marca errores. Claves: `GROQ_API_KEY`, `GEMINI_API_KEY`. Calibración: `node data/calibrar-jueces.mjs`.
- Juez de frases con Azure OpenAI (Microsoft Foundry), opcional y de pago; lo que Microsoft recomienda desde que retiró la evaluación de gramática de Pronunciation Assessment (`server/voice/juez.js`).
  - Solo en respuestas libres (Mesas con tus palabras y Pronunciar); la lectura guiada no lo usa. Solo recibe texto, nunca audio.
  - Su nota pesa 65 % de «Frase» y las reglas 35 %; si cualquiera de los dos ve un error, no hay 5 estrellas. Entiende otras palabras con el mismo sentido y muestra «Mejor así:» con la frase del alumno corregida.
  - Opcional: sin `AZURE_OPENAI_*` todo sigue con las reglas. Si falla, tarda más de 7 s o se acaba el tope mensual (`LIMIT_JUDGE_TOKENS_MONTH`), también.

- Corrección nueva y más justa: cada respuesta tiene dos notas, **Frase** (cómo está armada) y **Voz** (pronunciación).
  - La frase se revisa con reglas propias (`server/construccion.js`): orden, piezas que faltan y unos 25 errores típicos de quien habla español (I am agree, what you want, can to, he have, I no have, I bring → I will bring, here your check, artículos, comparativos...). Cada error se explica con un ejemplo.
  - La voz usa todo lo que mide Azure: precisión, fluidez, prosodia (entonación y ritmo, activada en esta versión) y, al leer, que la frase esté completa. Una palabra que casi no se entiende pone techo.
  - Las 5 estrellas piden frase bien armada **y** buena voz; una parte floja no se compensa con la otra. Sin revisión de voz (solo texto) el máximo es 4.
  - En los turnos libres vale cualquier frase propia bien armada que responda al cliente; ya no hace falta parecerse a un modelo.
- Más XP: un día completo da 55 XP (antes 40) y los niveles cuestan menos (250 y +80 por nivel).
- Diccionario VIP: 4 tablas nuevas (Para armar frases, Problemas y soluciones, Desayuno y brunch, En el turno) y 22 verbos más.
- Juegos de Temas: dos rondas nuevas, «Ordena la frase» y «Escucha y elige».
- 49 frases nuevas (tema nuevo: Desayuno), 3 mesas nuevas (Desayuno, Happy hour, No es el término que pidió) y 10 situaciones nuevas en Pronunciar.

## 1.2.0

- Diccionario VIP dentro de Aprender palabras: tablas largas por tema, con buscador, cómo suena, y verbos en presente, pasado, futuro y -ing. Se toca una palabra para oírla.
- Temas ahora son juegos con esas palabras: parejas, significado, armar la palabra y pasados de verbos. Cuentan para la meta del día.
- Generar frases prioriza frases con las palabras ya practicadas en los Temas.
- Revisión de voz: entiende palabras de igual sentido, ignora muletillas y una palabra mal dicha no llega a 5 estrellas.
- Más práctica simplificada: Mesas clásicas y Diagnóstico salen del menú.

## 1.1.0

- Mesas: conversaciones nuevas y más cortas (3 a 6 turnos), con muchos saludos y formas de responder, y 37 situaciones. Se ve lo último que dijiste, y el cliente tiene nombre.
- Turnos sin frase a la vista: valen varias respuestas correctas y decirlo con otras palabras.
- Meta diaria: 2 tandas, 2 mesas y 2 audios o situaciones.
- Propinas: cada estrella vale $2, para que las mesas cortas sigan alcanzando para comprar.
- Aprender palabras: tandas de 4 frases en menos pantallas; las palabras ya vistas no se repiten y quedan en Mis palabras.
- Escuchar: sobre todo frases de clientes, con voces de muchos países. Pronunciar: más situaciones.
- Hasta 7 alumnos.

## 1.0.0

- Temporada nueva: todo el juego empieza desde cero para todas las cuentas (racha, XP, monedas, propinas, mesas, dificultad, frases vistas, logros, compras y protectores). Se quedan las cuentas y no se borran datos.
- Más azar: la memoria de lo visto dura entre días y Aprender da primero frases nuevas.
- Propinas: cada estrella es $1 y la mesa perfecta suma $5. Se guardan como monedas para la Tienda.
- Tienda: 8 animales además de la capibara, y ropa, sombreros, lentes y accesorios de cuello, por categorías y con probador. Toda cuenta empieza con la capibara.
- Ranking con la mascota de cada participante.
- Menos botones: una acción principal por pantalla; repetir, oírse y saltar quedan como acciones pequeñas.
- Pantalla de novedades, una sola vez.

## 0.9.0-piloto

- La racha pide completar el mismo día 2 tandas de frases, 2 mesas y 6 audios o situaciones. Se paga al llegar a cada meta.
- Calificación de 5 estrellas y propina de máximo $12 por mesa. Las propinas ya ganadas no cambian.
- Mesas: flecha del cliente a tu turno; unos turnos muestran la frase en inglés y otros se responden solos, con pista. Las dos primeras mesas guían todo.
- Explicaciones de primera vez en cada sección, con flechas, que quedan a un toque en "¿Cómo funciona?".
- Nivel de la cuenta por XP, con barra y nombre: arriba, en Hoy, en Perfil y en la barra lateral. Cada nivel pide más XP que el anterior. La dificultad de Mesas se llama ahora Dificultad.
- Rediseño: Tienda y Ranking en el menú, secciones desplegables, calendario por semanas, podio, versión de PC con barra lateral y más animación.
- Ranking por racha y por propinas con todas las cuentas activas, también la que administra.
- Con una versión nueva abierta en el teléfono, la siguiente navegación recarga sola.
- Pestañas renombradas: Aprender palabras; Pronunciar y escuchar.
- 214 frases nuevas (414 en total), con pronunciación.
- Aprender palabras: el botón genera tandas al azar de todos los temas, sin fin.
- Escuchar: audios al azar con voces de distintos países; se oyen sin ver el texto y se repiten.
- Pronunciar: se lee lo que dice un cliente o una situación y se responde con palabras propias, con guía y pista opcional. Se evalúa la pronunciación de lo dicho y se revisa por palabras clave si responde.

## 0.5.3-piloto (2026-11-06)

- La grabación ya no pierde el inicio de la voz: "Habla ahora" solo aparece cuando se está grabando, se espera a que el micrófono entregue sonido y se quitan los filtros de eco y ruido, que al arrancar recortan las primeras sílabas.
- Voces masculinas latinas para imitar, alternando México y Venezuela: cada frase nueva cambia de voz y la misma frase conserva la suya: "Escuchar cómo se dice", tocar una palabra, Mejorar y los ejemplos de Hablar. Los clientes conservan sus voces.

## 0.5.2-piloto (2026-11-06)

- Hablar es solo por voz: sin cuadros para escribir, también en el resumen. La app entiende lo que dijiste y los ejemplos se tocan para oírlos. Si no hay micrófono, se elige una respuesta tocándola.
- Botón para escuchar tu propia grabación en Mesas, Mejorar y Hablar. Vive solo en memoria mientras sigues en esa pantalla.
- Mesas retira las ayudas por nivel: 1 con todo, 2 sin pronunciación, 3 solo en español y 4 solo el objetivo. Todo queda a un toque y el modelo se muestra al responder. La revisión sigue comparando con la frase modelo; si no coincide en un intento sin ayuda, se muestra el modelo sin marcarlo como error.
- Apartado en Mesas, Mejorar y Hablar: la pronunciación escrita es solo una ayuda y lo importante es aprender la palabra en inglés.
- Pronunciación revisada palabra por palabra; las escrituras dudosas se eligieron midiendo con Azure una voz en español que las lee.
- Pronunciación escrita en español bajo cada frase que se dice en Mesas y Mejorar, y en las respuestas de ejemplo de Hablar (`content/pronunciacion.js`). Es aproximada; el modelo sigue siendo el audio.

## 0.5.1-piloto (2026-11-06)

- Avisos técnicos en Administración, dentro de Comentarios: audio bloqueado, micrófono, voz o errores de pantalla, con el tipo de teléfono. Un aviso por tipo y día; solo códigos conocidos, sin audio ni texto del alumno.
- Contraseñas: cada alumno puede cambiar la suya en Perfil, Ajustes, y la administración puede crear una temporal. Cierra las sesiones y no cambia el progreso.
- Si el teléfono bloquea el sonido, se resalta el altavoz con un aviso en vez de quedarse en silencio.
- Las palabras por mejorar se tocan para oírlas despacio.
- Nivel y propinas también en Hoy y Perfil.

## 0.5.0-piloto, rediseño (2026-11-06)

- Gemini fuera de la app: las mesas salen del generador propio y toda la voz pasa por Azure Speech. Se retiran su adaptador y su sistema de cuotas.
- Más entretenida: propina por turno y bono por mesa perfecta, racha de turnos con 3 estrellas, sonidos, confeti y «Otra mesa» sin volver al menú.
- Más fluida: la grabación se detiene sola al terminar de hablar, la voz del siguiente turno llega precargada, el resultado y «Seguir» caben en una pantalla, y el micrófono muestra el volumen.
- Corrección: la caché de voz podía reproducir la frase con la voz de otro personaje con el mismo ánimo.
- Pantallas clásicas sin jerga técnica ni opciones que no se pueden usar.
- La práctica diaria son tres secciones: Aprender (solo texto), Mesas (solo voz, con «Generar mesa») y Mejorar (solo voz: pronunciar y escuchar). Cualquiera cuenta para la racha; las tres completan el día. Sin migración de datos: se guarda dentro de la jornada.
- 200 frases para principiantes en 18 temas, explicadas palabra por palabra (`content/frases.js`, `content/frases-mas.js`).
- Generador de mesas al azar (`content/mesas.js`): 24 situaciones (cena, reservación, lista de espera, alergia, queja, plato agotado y más), personaje, acento, ánimo, pedido e imprevistos, guiando siempre qué decir. 
- Niveles de mesas por mesas atendidas en total (nivel 2 a las 4, nivel 3 a las 10, nivel 4 a las 20): cada uno abre situaciones nuevas y alarga los turnos, hasta 10. No repite situación ni persona recientes. Los imprevistos no cortan un intercambio ni ignoran una pregunta del alumno.
- La voz se compara con la frase guía: palabras entendidas y estrellas. No mide acento ni fonética.
- Interfaz nueva: lienzo negro, un color por sección, menos texto, navegación Hoy, Aprender, Mesas, Mejorar y Perfil. Lecciones y mesas clásicas siguen en Perfil, «Más práctica».
- Frases de voz en caché.
- Azure Speech (`AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION`), en modo piloto: voz del cliente, transcripción y evaluación de pronunciación palabra por palabra contra una frase que decide el servidor. 45 personajes con voces reales de 15 orígenes, y la velocidad de la voz cambia según el ánimo. Los límites mensuales se ajustan por defecto al plan gratuito F0.

## 0.4.0-piloto, ajuste (2026-11-06)

- En las mesas que terminan confirmando una orden (Dinner for two, Coffee and cocktails, Table of three), si la confirmación queda mal el cliente ya no responde que está perfecta y el resultado es «Completado», no «Resuelto». La XP no cambia. Los resultados ya guardados no se recalculan.
- Los avisos sobre órdenes se leen bien en español: «del ribeye», «Faltaron los espárragos», mayúscula inicial y «es uno solo» o «es una sola» según el plato.

## 0.3.0-piloto (2026-11-05)

### Evaluación
- Las dudas y negaciones se valoran por afirmación: «not sure about the price» ya no excusa «it is totally safe».
- Órdenes estructuradas (`server/order.js`): plato, cantidad, término, ingredientes, sustituciones y su plato, con el estado final si el cliente cambia de opinión. Se usan en simulaciones, diagnóstico y confirmaciones complejas.
- Erratas: se acepta una letra de más, de menos o dos letras invertidas. Cambiar una letra por otra queda en «Necesita revisión», porque suele ser otra palabra.
- Las construcciones subordinadas válidas («let me know what you want») ya no se marcan como error ni como tono brusco.
- Repetir palabras («water water water») no cuenta como participación, aunque existan en el vocabulario.

### Catálogo
- Auditoría de las alternativas de las 636 entradas. Cada una distingue equivalentes, relacionados, ejemplos y contrastes.
- Las sesiones en curso conservan su respuesta aunque cambie el catálogo.

### Progreso e idempotencia
- Lecciones, repaso libre, diagnóstico y sesión diaria: repetir una petición devuelve lo registrado y no suma evidencia, errores, logros, monedas ni XP.
- Los reintentos son explícitos y deben traer una respuesta distinta.
- Reenviar una ronda del diagnóstico la reemplaza en lugar de acumularse.

### Producto
- Palabras: búsqueda y filtros en todas las vistas, limpiar filtros, totales y ficha con estado, práctica, audio real y contrastes.
- Primer uso: bienvenida, diagnóstico y paso directo a «Empezar mi práctica».
- Hoy: mínimo del día, lo ganado hoy y qué sigue mañana.
- Mesas por texto como vía principal cuando no hay transcripción conectada.
- Comentarios: «Reportar un problema», con bandeja en Administración.
- Aviso de versión nueva cuando el servidor se actualiza con la página abierta.
- Recuperación ante cortes de red: la respuesta se conserva y reenviarla no se cuenta doble.

### Migración v2 → v3
Automática al arrancar, con copia previa `<base>.respaldo-v2-<fecha>`. Añade `lesson_answers.result`, `lesson_answers.answer_hash` y las tablas `feedback` e `idempotency`. No borra ni modifica progreso.

## 0.2.0 (2026-11-05)

Evaluador local por dimensiones, diagnóstico por rondas, estados intentado/completado/resuelto, privacidad de citas, 48 microlecciones, 16 simulaciones y 636 expresiones. Migración v1 → v2.

## 0.1.0 (2026-11-05)

Primera versión: acceso por invitación, sesión diaria, rachas, recompensas, Ruta, Hablar en demo, Palabras y Perfil.
