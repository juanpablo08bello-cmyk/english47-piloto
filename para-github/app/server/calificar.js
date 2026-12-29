// Calificación de una respuesta hablada. Regla de oro: se premia hacerse entender; el acento nunca se castiga.
import { constructionScore, speechTokens } from '../../server/construccion.js';
import { normalize } from '../../server/text.js';
import { casi, hablado, mismoSonido } from './hablado.js';

const CONSEJOS = [
  [/^th|th$/, 'Para «th», pon la punta de la lengua entre los dientes y sopla.'],
  [/^s[ptkmnl]/, 'Empieza directo con la S, sin decir «es» antes.'],
  [/^h/, 'La H suena como una J muy suave.'],
  [/sh/, '«Sh» suena como cuando pides silencio.'],
  [/v/, 'Para la V, apoya los dientes de arriba en el labio de abajo.'],
  [/ed$/, 'Termina en seco: la «-ed» casi nunca suma una sílaba.'],
  [/ing$/, 'En «-ing», la G casi no se oye.'],
  [/ee|ea/, 'Es una I larga, como sonriendo.'],
];
export const consejo = (w) => CONSEJOS.find(([re]) => re.test(normalize(w)))?.[1] ?? 'Escúchala despacio y repítela sola antes de decir toda la frase.';

/** Alinea la frase pedida con lo que se oyó: qué palabras salieron. Usa subsecuencia común para no arrastrar un fallo a todo lo demás. */
export function palabras(objetivo, evaluadas) {
  const vistas = String(objetivo).split(/\s+/).filter((w) => /[a-z0-9]/i.test(w));
  const trozos = (w) => hablado(w).split(' ').flatMap((x) => speechTokens(mismoSonido(x.toLowerCase().replace(/[^a-z0-9']/g, ''))));
  // Una palabra vista puede ser varias dichas («$40» = forty dollars; «15-minute» = fifteen minute): cuenta si salieron todas.
  const a = vistas.flatMap((w, i) => trozos(w).map((t) => ({ t, i })));
  const b = evaluadas.filter((w) => w.error !== 'Omission').flatMap((w) => trozos(w.word).map((t) => ({ t, p: w.accuracy })));
  const d = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) d[i][j] = casi(a[i].t, b[j].t) ? d[i + 1][j + 1] + 1 : Math.max(d[i + 1][j], d[i][j + 1]);
  const notas = vistas.map(() => []); for (const x of a) notas[x.i].push(0); const puesto = vistas.map(() => 0);
  for (let i = 0, j = 0; i < a.length;) {
    const k = a[i].i; const mas = () => { puesto[k]++; i++; };
    if (j < b.length && casi(a[i].t, b[j].t)) { notas[k][puesto[k]] = b[j].p; j++; mas(); }
    else if (j >= b.length || d[i + 1][j] >= d[i][j + 1]) mas(); else j++;
  }
  return vistas.map((w, i) => { const p = notas[i].length ? Math.round(Math.min(...notas[i])) : 100; return { w, ok: p >= 55, p }; });
}

const estrellas = (n) => (n >= 90 ? 5 : n >= 78 ? 4 : n >= 62 ? 3 : n >= 42 ? 2 : n >= 18 ? 1 : 0);
const voz = (e) => {
  const acc = e.accuracy ?? e.score ?? 0; const flu = e.fluency ?? acc; const pro = e.prosody || acc;
  return 0.65 * acc + 0.2 * flu + 0.15 * pro;
};

/** Repetir una frase conocida. */
export function calificarFrase(objetivo, e) {
  const ws = palabras(objetivo, e.words ?? []);
  const cubiertas = ws.length ? ws.filter((w) => w.p > 0).length / ws.length : 0;
  const nota = Math.round(Math.min(100, voz(e)) * (0.25 + 0.75 * cubiertas));
  const floja = ws.filter((w) => !w.ok).sort((x, y) => (y.p > 0) - (x.p > 0) || x.p - y.p)[0];
  return {
    nota, estrellas: cubiertas === 0 ? 0 : estrellas(nota), oido: e.text ?? '', palabras: ws,
    bien: nota >= 62 && cubiertas >= 0.75,
    consejo: floja ? { palabra: floja.w.replace(/[.,!?]/g, ''), texto: floja.p > 0 ? consejo(floja.w) : 'Esta palabra no se oyó. Intenta decir la frase completa.' } : null,
    errores: [],
  };
}

/** Responder con palabras propias a un cliente: vale cualquier frase correcta que resuelva el momento. */
export function calificarRespuesta(modelos, e, juez = null) {
  const dicho = e.text || e.lexical || '';
  // Se compara lo dicho en palabras; el modelo que se muestra es el original.
  const habl = modelos.map(hablado); const c = constructionScore(hablado(dicho), habl); if (c.model) c.model = modelos[habl.indexOf(c.model)] ?? c.model;
  const claves = new Set(habl.flatMap((m) => speechTokens(m)).filter((w) => w.length > 3));
  const toca = speechTokens(hablado(dicho)).filter((w) => claves.has(w)).length;
  const enTema = juez && juez.onTopic !== null ? juez.onTopic || c.closeness >= 0.62 : c.closeness >= 0.42 || toca >= 2;
  const frase = juez ? Math.round(0.7 * juez.score + 0.3 * c.score) : c.score;
  let nota = Math.round(0.6 * frase + 0.4 * voz(e));
  if (!enTema) nota = Math.min(nota, 40);
  const errores = [...(juez?.errors ?? []).map((x) => x.es), ...(juez && juez.score >= 90 ? [] : c.issues.map((x) => x.es))].filter((x, i, all) => x && all.indexOf(x) === i).slice(0, 2);
  const ws = (e.words ?? []).filter((w) => w.error !== 'Omission').map((w) => ({ w: w.word, ok: w.accuracy >= 45, p: Math.round(w.accuracy) }));
  const floja = ws.filter((w) => !w.ok).sort((x, y) => x.p - y.p)[0];
  const corregida = juez?.corrected && normalize(juez.corrected) !== normalize(dicho) ? juez.corrected : null;
  return { nota, estrellas: Math.max(dicho ? 1 : 0, estrellas(nota)), oido: dicho, palabras: ws, bien: enTema && nota >= 60, enTema, corregida, modelo: c.model ?? modelos[0], errores: enTema ? errores : ['Eso no responde a lo que pidió el cliente. Mira el ejemplo e inténtalo otra vez.'], consejo: floja ? { palabra: floja.w, texto: consejo(floja.w) } : null };
}
