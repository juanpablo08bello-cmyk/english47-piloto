// Catálogo único: toda frase de la app es una TARJETA con el mismo formato, venga de donde venga.
// Lecciones, frases diarias, repaso y mesas trabajan con las mismas tarjetas, así lo aprendido en un sitio cuenta en todos.
import { VOCAB } from '../../content/vocab.js';
import { FRASES, TOPICS } from '../../content/frases.js';
import { FRASES_CONV_CUE, CATEGORIAS } from '../../content/conversacion.js';
import { UNITS } from '../../content/units.js';
import { VIP_TABLES } from '../../content/diccionario.js';
import { EJEMPLO_ES } from '../../content/ejemplos-es.js';

export const TARJETAS = new Map();
const clave = (en) => en.toLowerCase().replace(/[^a-z0-9' ]/g, '').trim();
const porTexto = new Map();

function agrega(t) {
  TARJETAS.set(t.id, t);
  if (!porTexto.has(clave(t.en))) porTexto.set(clave(t.en), t.id);
}
for (const v of VOCAB) {
  agrega({ id: `v:${v.id}`, en: v.phrase, es: EJEMPLO_ES[v.id] ?? v.es, palabra: v.en, palabraEs: v.es, pron: v.pron ?? null, cliente: v.guest ?? null, respuesta: v.reply ?? null, nivel: v.difficulty ?? 1, tema: `u${v.unit}` });
}
for (const f of FRASES) agrega({ id: `f:${f.id}`, en: f.en, es: f.es, partes: f.words, nivel: 1, tema: f.topic });
for (const c of FRASES_CONV_CUE) agrega({ id: `c:${c.id}`, en: c.en, es: c.es, cliente: c.cue ?? null, nivel: 2, tema: `conv-${c.cat}` });

export const tarjeta = (id) => TARJETAS.get(id) ?? null;
/** Evita enseñar dos veces la misma frase con distinto identificador. */
export const canonica = (id) => { const t = TARJETAS.get(id); return t ? porTexto.get(clave(t.en)) : null; };

const listaCategorias = Array.isArray(CATEGORIAS) ? CATEGORIAS : Object.entries(CATEGORIAS).map(([id, title]) => ({ id, title }));
const tituloDe = (c) => (typeof c === 'string' ? c : c.title ?? c.titulo ?? c.name ?? c.id);
export const TEMAS = [
  ...TOPICS.map((t) => ({ id: t.id, titulo: t.title, grupo: 'Servicio' })),
  ...listaCategorias.map((c) => ({ id: `conv-${c.id ?? c.key}`, titulo: tituloDe(c), grupo: 'Conversación' })),
].map((t) => ({ ...t, ids: [...TARJETAS.values()].filter((x) => x.tema === t.id).map((x) => x.id) })).filter((t) => t.ids.length);

export const UNIDADES = UNITS.map((u) => ({
  id: u.id, titulo: u.title, meta: u.goal,
  lecciones: u.lessons.map((l) => ({ id: l.id, titulo: l.title, meta: l.goal ?? null, vocab: l.vocab.map((v) => `v:${v}`).filter((id) => TARJETAS.has(id)), gramatica: l.grammar ?? null, ejercicios: l.exercises ?? [] })),
}));
export const LECCIONES = UNIDADES.flatMap((u) => u.lecciones.map((l) => ({ ...l, unidad: u.id })));
export const LECCION = new Map(LECCIONES.map((l) => [l.id, l]));

export const DICCIONARIO = VIP_TABLES.map((t) => ({ id: t.id, grupo: t.grupo, titulo: t.title, desc: t.desc, tipo: t.kind ?? 'lista', filas: t.rows }));
