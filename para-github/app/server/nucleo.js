// Reglas de la app: perfil, plan del día, recompensas, lecciones, cadena y mesas. Sin HTTP: se prueba directamente.
import { randomUUID } from 'node:crypto';
import { tx } from '../../server/db.js';
import { CLIENTES, buildMesa } from '../../content/mesas.js';
import { RESTAURANTES, RESTAURANTE_POR_ID } from '../../content/restaurantes.js';
import { LECCION, LECCIONES, TARJETAS, TEMAS, UNIDADES, canonica, tarjeta } from './catalogo.js';
import { DIAS_CADENA, DOMINADA, FRASES_CADENA, avanzarCadena, eslabon, racha, repasar } from './memoria.js';
import { addDays, diffDays, localDate, weekStart } from './fechas.js';
import { CLIENTES_VOZ, GRABADAS, claveVoz, urlVoz } from './voces-grabadas.js';
import { ARTICULO, PERSONA_INICIAL, ofertaDe, personaDe } from './tienda.js';
import { dibujo } from './imagenes.js';

export class Fallo extends Error { constructor(estado, codigo, mensaje) { super(mensaje); this.estado = estado; this.codigo = codigo; } }
export const META = { suave: 30, normal: 60, fuerte: 120 };
const RANGOS = [[0, 'Aprendiz'], [150, 'Ayudante de sala'], [500, 'Mesero'], [1200, 'Mesero de sección'], [2500, 'Mesero experto'], [4500, 'Capitán'], [8000, 'Jefe de sala'], [14000, 'Maître']];
export const rango = (xp) => { const i = RANGOS.findLastIndex(([n]) => xp >= n); return { n: i + 1, nombre: RANGOS[i][1], desde: RANGOS[i][0], hasta: RANGOS[i + 1]?.[0] ?? null, siguiente: RANGOS[i + 1]?.[1] ?? null }; };

const AJUSTES = { meta: 'normal', velocidad: 'normal', efectos: true, automatico: true, traduccion: true, tema: 'sistema', color: 'atardecer', letra: 'normal', ranking: true, movimiento: true, volumen: 1 };
const nuevo = () => ({ listo: false, nivel: 1, persona: { ...PERSONA_INICIAL }, compras: [], gastado: 0, libres: 1, ajustes: { ...AJUSTES }, lecciones: {}, cadena: [], grabadas: [], favoritas: [], recientes: [], mesas: 0, estrellas: 0, habladas: 0 });

export async function perfil(db, uid) {
  const r = await db.prepare('SELECT datos FROM e_perfil WHERE user_id=?').get(uid);
  const p = r ? JSON.parse(r.datos) : {};
  return { ...nuevo(), ...p, ajustes: { ...AJUSTES, ...p.ajustes }, persona: personaDe(p.persona) };
}
const guardar = (db, uid, p) => db.prepare('INSERT INTO e_perfil (user_id, datos) VALUES (?,?) ON CONFLICT (user_id) DO UPDATE SET datos=excluded.datos').run(uid, JSON.stringify(p));

/** Toda escritura pasa por aquí: una transacción con candado por alumno. Dos toques seguidos no pisan el progreso. */
export const cambiar = (db, uid, fn) => tx(db, async () => {
  if (db.lock) await db.lock(uid);
  const p = await perfil(db, uid);
  const out = await fn(p);
  await guardar(db, uid, p);
  return out;
});

const hoyDe = (u, ahora) => localDate(ahora, u.timezone);
/** La clave única hace imposible cobrar dos veces lo mismo aunque la red repita la petición. */
async function premiar(db, uid, clave, dia, xp, propina = 0) {
  const r = await db.prepare('INSERT INTO e_eventos (user_id, clave, dia, xp, propina) VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING').run(uid, clave, dia, xp, propina);
  if (!r.changes) return { xp: 0, propina: 0 };
  return { xp, propina };
}
const suma = async (db, uid, donde = '', ...args) => {
  const r = await db.prepare(`SELECT COALESCE(SUM(xp),0) xp, COALESCE(SUM(propina),0) propina FROM e_eventos WHERE user_id=? ${donde}`).get(uid, ...args);
  return { xp: Number(r.xp), propina: Number(r.propina) };
};
const XP_RACHA = 30;
async function marcarDia(db, uid, dia) {
  if ((await suma(db, uid, 'AND dia=?', dia)).xp < XP_RACHA) return false;
  return Boolean((await db.prepare(`INSERT INTO e_dias (user_id, dia, estado) VALUES (?,?,'hecho') ON CONFLICT DO NOTHING`).run(uid, dia)).changes);
}

async function anotarTarjeta(db, uid, id, bien, hoy) {
  const cid = canonica(id);
  if (!cid) return;
  const prev = await db.prepare('SELECT etapa, vence, aciertos, fallos, ultimo FROM e_tarjetas WHERE user_id=? AND id=?').get(uid, cid);
  const c = repasar(prev ?? null, bien, hoy);
  await db.prepare(`INSERT INTO e_tarjetas (user_id,id,etapa,vence,aciertos,fallos,ultimo) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT (user_id,id) DO UPDATE SET etapa=excluded.etapa, vence=excluded.vence, aciertos=excluded.aciertos, fallos=excluded.fallos, ultimo=excluded.ultimo`)
    .run(uid, cid, c.etapa, c.vence, c.aciertos, c.fallos, c.ultimo);
}

/** Si faltó un día y tiene «días libres», se usan solos para salvar la racha. */
async function salvarRacha(db, uid, p, hoy) {
  const ult = await db.prepare('SELECT MAX(dia) d FROM e_dias WHERE user_id=? AND dia<?').get(uid, hoy);
  if (!ult?.d) return false;
  const faltan = diffDays(hoy, ult.d) - 1;
  if (faltan < 1 || faltan > p.libres) return false;
  for (let i = 1; i <= faltan; i++) await db.prepare(`INSERT INTO e_dias (user_id,dia,estado) VALUES (?,?,'libre') ON CONFLICT DO NOTHING`).run(uid, addDays(ult.d, i));
  p.libres -= faltan;
  return true;
}

// ───────── Ruta ─────────
/** Se avanza en orden dentro de cada unidad; las unidades por debajo del nivel elegido quedan abiertas desde el principio. */
export function ruta(p) {
  let previaLista = true;
  return UNIDADES.map((u) => {
    const lecciones = u.lecciones.map((l) => {
      const hecha = p.lecciones[l.id];
      const abierta = Boolean(hecha) || previaLista || u.id <= p.nivel;
      previaLista = Boolean(hecha);
      return { id: l.id, titulo: l.titulo, meta: l.meta, hecha: Boolean(hecha), estrellas: hecha?.estrellas ?? 0, abierta };
    });
    return { id: u.id, titulo: u.titulo, meta: u.meta, lecciones, hechas: lecciones.filter((l) => l.hecha).length };
  });
}
const siguienteLeccion = (p) => LECCIONES.find((l) => !p.lecciones[l.id] && l.unidad >= p.nivel) ?? LECCIONES.find((l) => !p.lecciones[l.id]) ?? null;

const mezcla = (lista, rng = Math.random) => { const a = [...lista]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const corta = (id) => { const { cliente, en, es, palabra, palabraEs, pron } = tarjeta(id); return { id, en, es, img: dibujo({ en, palabra }), palabra, palabraEs: palabraEs ?? null, pron, cliente, voz: urlVoz(en), vozPalabra: urlVoz(palabra), vozCliente: urlVoz(cliente, 'f1') }; };
/** Tres significados parecidos en longitud y distintos entre sí. */
function distractores(t, n = 2) {
  const otras = mezcla([...TARJETAS.values()].filter((x) => x.id !== t.id && x.es !== t.es && x.id[0] === t.id[0]));
  const cerca = otras.filter((x) => Math.abs(x.es.length - t.es.length) < 14);
  return [...new Set((cerca.length >= n ? cerca : otras).map((x) => x.es))].slice(0, n);
}

/** Pasos de una lección: oír → entender → armar → decir → usar. Siempre termina hablando. */
export function pasosLeccion(l) {
  const ts = l.vocab.map(tarjeta);
  const pasos = [];
  for (const t of ts) {
    pasos.push({ tipo: 'conocer', tarjeta: corta(t.id) });
    pasos.push({ tipo: 'elegir', titulo: '¿Qué significa?', audio: t.en, voz: urlVoz(t.en), texto: t.en, tarjeta: t.id, opciones: mezcla([t.es, ...distractores(t)]), correcta: t.es });
    pasos.push({ tipo: 'decir', tarjeta: corta(t.id) });
  }
  if (l.gramatica) pasos.push({ tipo: 'clave', titulo: l.gramatica.title, texto: l.gramatica.text });
  for (const t of ts.filter((x) => { const n = x.en.split(' ').length; return n > 2 && n < 12; }).slice(0, 2)) pasos.push({ tipo: 'armar', pista: t.es, respuesta: t.en, voz: urlVoz(t.en), piezas: mezcla(t.en.replace(/[.,!?]/g, '').split(' ')), tarjeta: t.id });
  for (const e of l.ejercicios) {
    if (['choice', 'best_choice', 'distinguish'].includes(e.type) && e.options) pasos.push({ tipo: 'elegir', titulo: e.prompt, audio: e.audio ?? null, voz: urlVoz(e.audio, 'f1'), texto: e.guest ?? null, opciones: mezcla(e.options), correcta: e.answer, porque: e.why ?? e.reason ?? null });
    else if (e.type === 'order') pasos.push({ tipo: 'armar', pista: e.cue, respuesta: e.answer, voz: urlVoz(e.answer), tambien: e.acceptAlso ?? [], piezas: mezcla(e.answer.replace(/[.,!?]/g, '').split(' ')), porque: e.why ?? null });
  }
  const resp = l.ejercicios.find((e) => e.type === 'respond');
  const base = ts.find((t) => t.cliente && t.respuesta);
  if (resp) pasos.push({ tipo: 'responder', id: `l:${l.id}`, cliente: resp.guest, vozCliente: urlVoz(resp.guest, 'f1'), vozEjemplo: urlVoz(resp.reply), guia: resp.cue, ejemplo: resp.reply });
  else if (base) pasos.push({ tipo: 'responder', id: `t:${base.id}`, cliente: base.cliente, vozCliente: urlVoz(base.cliente, 'f1'), vozEjemplo: urlVoz(base.respuesta), guia: `Usa: ${base.palabra ?? base.en}`, ejemplo: base.respuesta });
  for (const t of ts) pasos.push({ tipo: 'decir', memoria: true, tarjeta: corta(t.id) });
  return pasos;
}
/** Modelos de una respuesta libre. El servidor decide contra qué se califica, nunca el teléfono. */
export function modelosDe(id) {
  if (id.startsWith('l:')) { const e = LECCION.get(id.slice(2))?.ejercicios.find((x) => x.type === 'respond'); return e ? { modelos: [e.reply, e.alt].filter(Boolean), cliente: e.guest, meta: e.cue } : null; }
  if (id.startsWith('t:')) { const t = tarjeta(id.slice(2)); return t?.respuesta ? { modelos: [t.respuesta, t.en], cliente: t.cliente, meta: null } : null; }
  return null;
}

export function leccion(p, id) {
  const l = LECCION.get(id);
  if (!l) throw new Fallo(404, 'no_existe', 'Esa lección no existe.');
  if (!ruta(p).flatMap((u) => u.lecciones).find((x) => x.id === id).abierta) throw new Fallo(403, 'cerrada', 'Termina la lección anterior para abrir esta.');
  return { id, titulo: l.titulo, unidad: l.unidad, pasos: pasosLeccion(l) };
}

const limpia = (lista) => (Array.isArray(lista) ? lista : []).filter((r) => r && typeof r.id === 'string' && TARJETAS.has(r.id)).slice(0, 60);

export const terminarLeccion = (db, u, id, { resultados, aciertos, total }, ahora) => cambiar(db, u.id, async (p) => {
  leccion(p, id);
  const hoy = hoyDe(u, ahora);
  const n = Math.max(1, Math.min(200, Number(total) || 1)); const ok = Math.max(0, Math.min(n, Number(aciertos) || 0));
  const estrellas = ok / n >= 0.9 ? 3 : ok / n >= 0.7 ? 2 : 1;
  const primera = !p.lecciones[id];
  p.lecciones[id] = { estrellas: Math.max(estrellas, p.lecciones[id]?.estrellas ?? 0), dia: p.lecciones[id]?.dia ?? hoy };
  for (const r of limpia(resultados)) await anotarTarjeta(db, u.id, r.id, Boolean(r.bien), hoy);
  if (primera) p.cadena = rellenarCadena(p, LECCION.get(id).vocab);
  const premio = await premiar(db, u.id, primera ? `leccion:${id}` : `leccion:${id}:${hoy}`, hoy, primera ? 30 : 10, primera ? 5 * estrellas : 2);
  return { estrellas, premio, racha: await marcarDia(db, u.id, hoy) };
});

// ───────── Repaso ─────────
export async function repaso(db, u, ahora, { tema = null, max = 12 } = {}) {
  const hoy = hoyDe(u, ahora);
  let ids;
  if (tema) {
    const t = TEMAS.find((x) => x.id === tema);
    if (!t) throw new Fallo(404, 'no_existe', 'Ese tema no existe.');
    const vistas = new Map((await db.prepare('SELECT id, vence FROM e_tarjetas WHERE user_id=?').all(u.id)).map((r) => [r.id, r.vence]));
    // Primero lo vencido, luego lo nuevo, al final lo que ya sabe: siempre hay algo que practicar.
    const peso = (id) => { const v = vistas.get(canonica(id)); return v === undefined ? 1 : v <= hoy ? 0 : 2; };
    ids = mezcla(t.ids).sort((a, b) => peso(a) - peso(b)).slice(0, 8);
  } else ids = (await db.prepare('SELECT id FROM e_tarjetas WHERE user_id=? AND vence<=? ORDER BY vence, etapa LIMIT ?').all(u.id, hoy, max)).map((r) => r.id).filter((id) => TARJETAS.has(id));
  return { tema, tarjetas: ids.map(corta) };
}
export const terminarRepaso = (db, u, { resultados, tema }, ahora) => cambiar(db, u.id, async () => {
  const hoy = hoyDe(u, ahora); const lista = limpia(resultados);
  if (!lista.length) throw new Fallo(400, 'vacio', 'No hay nada que guardar.');
  let xp = 0; let propina = 0;
  for (const r of lista) {
    await anotarTarjeta(db, u.id, r.id, Boolean(r.bien), hoy);
    const g = await premiar(db, u.id, `t:${r.id}:${hoy}`, hoy, r.bien ? 3 : 1, 0); xp += g.xp;
  }
  const g = await premiar(db, u.id, `repaso:${tema || 'dia'}:${hoy}`, hoy, 5, 4); xp += g.xp; propina += g.propina;
  return { premio: { xp, propina }, racha: await marcarDia(db, u.id, hoy) };
});

// ───────── Cadena ─────────
function rellenarCadena(p, preferidas = []) {
  const usadas = new Set([...p.cadena.map((e) => e.id), ...p.grabadas]);
  const cola = [...preferidas, ...LECCIONES.filter((l) => l.unidad >= p.nivel).flatMap((l) => l.vocab), ...LECCIONES.flatMap((l) => l.vocab)];
  const out = [...p.cadena];
  for (const id of cola) { if (out.length >= FRASES_CADENA) break; if (!usadas.has(id)) { usadas.add(id); out.push(eslabon(id)); } }
  return out;
}
const vistaCadena = (p, hoy) => ({ dias: DIAS_CADENA, grabadas: p.grabadas.length, frases: p.cadena.map((e) => ({ ...corta(e.id), dia: e.dia, hechaHoy: e.ultimo === hoy, reinicios: e.reinicios })) });
export const cadena = (db, u, ahora) => cambiar(db, u.id, async (p) => { p.cadena = rellenarCadena(p); return vistaCadena(p, hoyDe(u, ahora)); });
export const decirCadena = (db, u, id, recordada, ahora) => cambiar(db, u.id, async (p) => {
  const hoy = hoyDe(u, ahora); const i = p.cadena.findIndex((e) => e.id === id);
  if (i < 0) throw new Fallo(404, 'no_existe', 'Esa frase ya no está en tu cadena.');
  const r = avanzarCadena(p.cadena[i], recordada, hoy);
  let premio = { xp: 0, propina: 0 };
  if (r.evento !== 'ya') {
    p.cadena[i] = r.eslabon;
    await anotarTarjeta(db, u.id, id, recordada, hoy);
    premio = await premiar(db, u.id, `cadena:${id}:${hoy}`, hoy, recordada ? 5 : 2, r.evento === 'grabada' ? 15 : 0);
    if (r.evento === 'grabada') { p.grabadas.push(id); p.cadena.splice(i, 1); }
  }
  return { evento: r.evento, dia: r.eslabon.dia, premio, racha: await marcarDia(db, u.id, hoy), quedan: p.cadena.filter((e) => e.ultimo !== hoy).length };
});

// ───────── Mesas (infinitas) ─────────
const abiertos = (p) => RESTAURANTES.map((r) => ({ id: r.id, nombre: r.nombre, local: r.local, desc: r.blurb, pide: r.desbloqueo?.mesas ?? 0, abierto: p.mesas >= (r.desbloqueo?.mesas ?? 0) }));
export const salas = (p) => ({ restaurantes: abiertos(p), clientes: Object.entries(CLIENTES).map(([id, c]) => ({ id, nombre: c.es, desc: c.blurb })), hechas: p.mesas, dificultad: dificultad(p) });
const dificultad = (p) => (p.mesas < 4 ? 1 : p.mesas < 12 ? 2 : p.mesas < 30 ? 3 : 4);
/** Lo que ve el teléfono: el ejemplo solo viaja completo en los turnos guiados. */
const vistaMesa = (m) => ({ id: m.id, titulo: m.titulo, escena: m.escenaEs, nivel: m.nivel, local: m.local, sala: m.sala, persona: m.persona, grupo: m.grupo, cierre: { ...m.cierre, voz: urlVoz(m.cierre.en, m.persona.voz) }, turno: m.turnos.findIndex((t) => !t.hecho), turnos: m.turnos.map((t) => ({ cliente: { ...t.cliente, voz: urlVoz(t.cliente.en, m.persona.voz) }, meta: t.meta, ejemplo: t.modelos[0], vozEjemplo: urlVoz(t.modelos[0]), ejemploEs: t.ejemploEs, guiado: t.guiado, estrellas: t.estrellas ?? 0, hecho: Boolean(t.hecho) })) });

export const abrirMesa = (db, u, { local = 'cafe', cliente = null, nivel = null }, ahora) => cambiar(db, u.id, async (p) => {
  const r = abiertos(p).find((x) => x.id === local);
  if (!r) throw new Fallo(404, 'no_existe', 'Ese restaurante no existe.');
  if (!r.abierto) throw new Fallo(403, 'cerrado', `Atiende ${r.pide} mesas para trabajar en ${r.local}.`);
  const nv = [1, 2, 3, 4].includes(Number(nivel)) ? Number(nivel) : dificultad(p);
  // Se arma una mesa al azar hasta que todas sus frases estén grabadas: combinaciones infinitas, voz siempre real.
  const armar = () => buildMesa(Math.random, { level: nv, restaurant: RESTAURANTE_POR_ID.get(local), cliente: Object.hasOwn(CLIENTES, cliente ?? '') ? cliente : null, avoidScenes: p.recientes.map((x) => x[0]), avoidNames: p.recientes.slice(-6).map((x) => x[1]) });
  const vozDe = (x) => { const v = CLIENTES_VOZ[x.persona.gender]; return v[[...x.persona.name].reduce((a, c) => a + c.charCodeAt(0), 0) % v.length]; };
  const completa = (x) => [...x.steps.map((s) => s.guest.en), x.closing.en].every((l) => GRABADAS.has(claveVoz(l, vozDe(x)))) && x.steps.every((s) => GRABADAS.has(claveVoz(s.say.en, 'guia')));
  let m = armar(); for (let i = 0; GRABADAS.size && i < 60 && !completa(m); i++) m = armar();
  p.recientes = [...p.recientes, [m.scene, m.persona.name]].slice(-14);
  const guia = { 1: 1, 2: 0.6, 3: 0.3, 4: 0 }[nv];
  const datos = {
    id: randomUUID(), titulo: m.title, escenaEs: m.sceneEs, nivel: nv, local: r.local, sala: local, grupo: m.party, cierre: m.closing,
    persona: { nombre: m.persona.name, genero: m.persona.gender, voz: vozDe(m), tono: 0.94 + ([...m.persona.name].reduce((a, c) => a + c.charCodeAt(0), 0) % 7) * 0.02, animo: m.persona.moodEs, acento: m.persona.accentEs },
    turnos: m.steps.map((s) => ({ cliente: s.guest, meta: s.say.goal, modelos: [...new Set([s.say.en, ...(s.say.alts ?? [])])], ejemploEs: s.say.es, guiado: Math.random() < guia })),
  };
  await db.prepare(`DELETE FROM e_mesas WHERE user_id=? AND (dia<? OR estado='abierta')`).run(u.id, addDays(hoyDe(u, ahora), -2));
  await db.prepare('INSERT INTO e_mesas (id,user_id,dia,estado,datos) VALUES (?,?,?,?,?)').run(datos.id, u.id, hoyDe(u, ahora), 'abierta', JSON.stringify(datos));
  return vistaMesa(datos);
});
export async function leerMesa(db, u, id) {
  const r = await db.prepare('SELECT estado, datos FROM e_mesas WHERE id=? AND user_id=?').get(String(id), u.id);
  if (!r) throw new Fallo(404, 'no_existe', 'Esa mesa ya se cerró. Abre otra.');
  return { ...JSON.parse(r.datos), estado: r.estado };
}
export async function turnoMesa(db, u, id, i) {
  const m = await leerMesa(db, u, id); const t = m.turnos[i];
  if (!t || m.estado !== 'abierta') throw new Fallo(409, 'turno', 'Ese turno ya pasó.');
  return { modelos: t.modelos, cliente: t.cliente.en, meta: t.meta };
}
/** Guarda el mejor intento del turno. `seguir` lo da por terminado. */
export const anotarTurno = (db, u, id, i, { estrellas = 0, seguir = false }) => tx(db, async () => {
  if (db.lock) await db.lock(u.id);
  const m = await leerMesa(db, u, id); const t = m.turnos[i];
  if (!t || m.estado !== 'abierta') throw new Fallo(409, 'turno', 'Ese turno ya pasó.');
  t.estrellas = Math.max(t.estrellas ?? 0, estrellas); if (seguir) t.hecho = true;
  const { estado, ...datos } = m;
  await db.prepare('UPDATE e_mesas SET datos=? WHERE id=?').run(JSON.stringify(datos), m.id);
  return vistaMesa(m);
});
export const cerrarMesa = (db, u, id, ahora) => cambiar(db, u.id, async (p) => {
  const m = await leerMesa(db, u, id); const hoy = hoyDe(u, ahora);
  if (m.turnos.some((t) => !t.hecho)) throw new Fallo(409, 'pendiente', 'Todavía quedan turnos en esta mesa.');
  const total = m.turnos.reduce((a, t) => a + (t.estrellas ?? 0), 0); const media = total / m.turnos.length;
  const flojos = m.turnos.filter((t) => (t.estrellas ?? 0) < 4).slice(0, 3).map((t) => ({ en: t.modelos[0], es: t.ejemploEs, voz: urlVoz(t.modelos[0]) }));
  if (m.estado === 'cerrada') return { estrellas: media, premio: { xp: 0, propina: 0 }, flojos, racha: false };
  const hoyMesas = Number((await db.prepare(`SELECT COUNT(*) n FROM e_mesas WHERE user_id=? AND dia=? AND estado='cerrada'`).get(u.id, hoy)).n);
  const factor = hoyMesas < 8 ? 1 : 0.5; // Las mesas son infinitas; el valor baja un poco para que el ranking premie constancia.
  const premio = total ? await premiar(db, u.id, `mesa:${m.id}`, hoy, Math.round((8 + media * 4) * factor), Math.round((total + (media === 5 ? 5 : 0)) * factor * (0.7 + 0.1 * m.nivel))) : { xp: 0, propina: 0 };
  await db.prepare(`UPDATE e_mesas SET estado='cerrada' WHERE id=?`).run(m.id);
  if (total) { p.mesas += 1; p.estrellas += total; }
  return { estrellas: media, premio, flojos, racha: await marcarDia(db, u.id, hoy) };
});

// ───────── Resumen, ranking y tienda ─────────
export const sumarVoz = (db, uid) => cambiar(db, uid, async (p) => { p.habladas += 1; });

export async function estado(db, u, ahora) {
  const hoy = hoyDe(u, ahora);
  const previo = await perfil(db, u.id);
  // La lectura normal no escribe: solo entra en transacción cuando de verdad hay algo que preparar.
  const ult = await db.prepare('SELECT MAX(dia) d FROM e_dias WHERE user_id=? AND dia<?').get(u.id, hoy);
  const faltan = ult?.d ? diffDays(hoy, ult.d) - 1 : 0;
  let salvada = false;
  if (previo.cadena.length < FRASES_CADENA || (faltan >= 1 && faltan <= previo.libres)) salvada = await cambiar(db, u.id, async (x) => { x.cadena = rellenarCadena(x); return salvarRacha(db, u.id, x, hoy); });
  const p = await perfil(db, u.id);
  const dias = await db.prepare('SELECT dia, estado FROM e_dias WHERE user_id=? ORDER BY dia').all(u.id);
  const [total, dia, semana] = [await suma(db, u.id), await suma(db, u.id, 'AND dia=?', hoy), await suma(db, u.id, 'AND dia>=?', weekStart(hoy))];
  const cuenta = await db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(CASE WHEN etapa>=${DOMINADA} THEN 1 ELSE 0 END),0) d, COALESCE(SUM(CASE WHEN vence<=? THEN 1 ELSE 0 END),0) v FROM e_tarjetas WHERE user_id=?`).get(hoy, u.id);
  const claves = (await db.prepare('SELECT clave FROM e_eventos WHERE user_id=? AND dia=?').all(u.id, hoy)).map((r) => r.clave);
  const prox = siguienteLeccion(p); const vencidas = Number(cuenta.v);
  const plan = [
    { id: 'cadena', titulo: 'Tus frases de cada día', detalle: `${p.cadena.filter((e) => e.ultimo === hoy).length} de ${p.cadena.length} dichas de memoria`, hecho: p.cadena.length > 0 && p.cadena.every((e) => e.ultimo === hoy), ir: '#/cadena', min: 3 },
    { id: 'leccion', titulo: prox ? prox.titulo : 'Repite tu lección favorita', detalle: prox ? `Unidad ${prox.unidad}` : 'Terminaste la ruta', hecho: claves.some((c) => c.startsWith('leccion:')), ir: prox ? `#/leccion/${prox.id}` : '#/ruta', min: 7 },
    { id: 'mesa', titulo: 'Atiende una mesa', detalle: 'Un cliente nuevo te espera', hecho: claves.some((c) => c.startsWith('mesa:')), ir: '#/mesa', min: 5 },
    { id: 'repaso', titulo: 'Repasa antes de olvidar', detalle: vencidas ? `${vencidas} ${vencidas === 1 ? 'frase lista' : 'frases listas'}` : 'Estás al día', hecho: vencidas === 0, ir: '#/repaso', min: 3, opcional: vencidas === 0 },
  ];
  return {
    usuario: { id: u.id, nombre: u.display_name, usuario: u.username, admin: u.role === 'admin', zona: u.timezone },
    listo: p.listo, persona: p.persona, ajustes: p.ajustes, compras: p.compras, libres: p.libres, favoritas: p.favoritas, hoy, plan,
    meta: { xp: dia.xp, objetivo: META[p.ajustes.meta] ?? META.normal, racha: XP_RACHA }, xp: total.xp, semana: semana.xp, propinas: total.propina - p.gastado, rango: rango(total.xp), rangos: RANGOS.map(([xp, nombre]) => ({ xp, nombre })),
    racha: { ...racha(dias, hoy), salvada, dias: dias.slice(-60) }, tarjetas: { vistas: Number(cuenta.n), dominadas: Number(cuenta.d), vencidas, total: TARJETAS.size },
    cifras: { mesas: p.mesas, lecciones: Object.keys(p.lecciones).length, totalLecciones: LECCIONES.length, grabadas: p.grabadas.length, habladas: p.habladas, media: p.mesas ? p.estrellas : 0 },
  };
}

export async function ranking(db, u, ahora) {
  const hoy = hoyDe(u, ahora); const desde = weekStart(hoy);
  const filas = await db.prepare(`SELECT u.id, u.display_name nombre, COALESCE(SUM(e.xp),0) xp, COUNT(DISTINCT e.dia) dias FROM users u LEFT JOIN e_eventos e ON e.user_id=u.id AND e.dia>=? WHERE u.active=1 GROUP BY u.id, u.display_name`).all(desde);
  const out = [];
  for (const f of filas) { const p = await perfil(db, f.id); if (p.listo && (p.ajustes.ranking || f.id === u.id)) out.push({ nombre: f.nombre, xp: Number(f.xp), dias: Number(f.dias), persona: p.persona, yo: f.id === u.id }); }
  return { termina: addDays(desde, 7), filas: out.sort((a, b) => b.xp - a.xp || b.dias - a.dias || a.nombre.localeCompare(b.nombre)).map((f, i) => ({ ...f, puesto: i + 1 })) };
}

export const comprar = (db, u, id, ahora = Date.now()) => cambiar(db, u.id, async (p) => {
  const a = ARTICULO.get(id);
  if (!a) throw new Fallo(404, 'no_existe', 'Ese artículo no existe.');
  if (a.tipo !== 'util' && (a.precio === 0 || p.compras.includes(id))) return { ok: true };
  if (id === 'libre' && p.libres >= 2) throw new Fallo(409, 'maximo', 'Ya tienes 2 días libres, el máximo.');
  const o = ofertaDe(weekStart(hoyDe(u, ahora))); const precio = o.id === id ? o.precio : a.precio;
  if ((await suma(db, u.id)).propina - p.gastado < precio) throw new Fallo(409, 'propinas', 'Te faltan propinas. Atiende otra mesa y vuelve.');
  p.gastado += precio;
  if (id === 'libre') p.libres += 1; else { p.compras.push(id); p.persona[a.tipo] = a.valor; }
  return { ok: true };
});
export const vestir = (db, u, cambios) => cambiar(db, u.id, async (p) => {
  for (const [k, v] of Object.entries(cambios ?? {})) {
    if (k === 'quien') p.persona = personaDe({ ...p.persona, quien: v });
    else if (k === 'look' || k === 'fondo') { const a = ARTICULO.get(`${k}:${v}`); if (a && (a.precio === 0 || p.compras.includes(a.id))) p.persona[k] = v; }
  }
  return { persona: p.persona };
});
export const COLORES = ['atardecer', 'neon', 'jardin', 'caribe', 'cafetal', 'gala', 'algodon', 'mercado'];
const VALIDOS = { meta: Object.keys(META), velocidad: ['lenta', 'normal'], tema: ['sistema', 'claro', 'oscuro'], color: COLORES, letra: ['normal', 'grande'] };
export const ajustar = (db, u, cambios) => cambiar(db, u.id, async (p) => {
  for (const [k, v] of Object.entries(cambios ?? {})) {
    if (VALIDOS[k]) { if (VALIDOS[k].includes(v)) p.ajustes[k] = v; }
    else if (k === 'volumen') { if (typeof v === 'number' && v >= 0.3 && v <= 1) p.ajustes.volumen = v; }
    else if (typeof AJUSTES[k] === 'boolean' && typeof v === 'boolean') p.ajustes[k] = v;
  }
  return { ajustes: p.ajustes };
});
export const empezar = (db, u, { nivel, meta }) => cambiar(db, u.id, async (p) => {
  p.nivel = { nuevo: 1, algo: 3, trabajo: 5 }[nivel] ?? 1; if (META[meta]) p.ajustes.meta = meta;
  p.listo = true; p.cadena = rellenarCadena({ ...p, cadena: [] }); return { ok: true };
});
export const favorita = (db, u, id, si) => cambiar(db, u.id, async (p) => {
  const k = String(id).slice(0, 120); p.favoritas = p.favoritas.filter((x) => x !== k); if (si) p.favoritas = [...p.favoritas, k].slice(-300); return { favoritas: p.favoritas };
});
export async function listaTemas(db, u) {
  const vistas = new Set((await db.prepare('SELECT id FROM e_tarjetas WHERE user_id=? AND etapa>=2').all(u.id)).map((r) => r.id));
  return TEMAS.map((t) => ({ id: t.id, titulo: t.titulo, grupo: t.grupo, total: t.ids.length, sabidas: t.ids.filter((id) => vistas.has(canonica(id))).length }));
}
