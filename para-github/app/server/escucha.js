// Quién escucha al alumno. Se prueban en orden y, si uno falla o se queda sin cupo, descansa y pasa el siguiente:
//   Azure (mide pronunciación) → Whisper en Groq (dos modelos) → Gemini Transcribe → Gemini.
// Cupos gratis comprobados el 29/12/2026: Groq da 100 frases al día por modelo, por eso hay varios detrás.
// Si caen todos, el teléfono usa su propio reconocedor (ver web/src/lib/oido.ts) y aquí solo se califica el texto.
import { ProviderError } from '../../server/voice/providers.js';
import { speechTokens } from '../../server/construccion.js';

/** Sin medidor de sonidos, la nota sale de qué palabras se entendieron. Se dice así en pantalla: no se inventa fonética. */
export function desdeTexto(texto, seguridad = 0.9) {
  const p = Math.round(70 + 28 * Math.max(0, Math.min(1, seguridad)));
  return { status: 'ok', text: texto, lexical: texto, soloTexto: true, score: p, accuracy: p, fluency: p, prosody: p, words: texto.split(/\s+/).filter((w) => /[a-z0-9]/i.test(w)).map((word) => ({ word, accuracy: p, error: 'None' })) };
}
// Whisper inventa estas frases cuando solo hay ruido o silencio.
const FANTASMAS = new Set(['thank you', 'thanks for watching', 'you', 'bye', 'thank you for watching', 'thank you very much', 'so', 'okay', 'please subscribe']);
export const esFantasma = (texto, referencia, seg, voz = 1) => { const t = speechTokens(texto).join(' '); return !t || (FANTASMAS.has(t) && voz < 0.75 && !speechTokens(referencia).join(' ').includes(t)) || speechTokens(texto).length > 4 + seg * 6; };

async function pide(url, init, quien) {
  let r; try { r = await fetch(url, { ...init, signal: AbortSignal.timeout(9000) }); } catch { throw new ProviderError('network', `${quien} no respondió.`); }
  if (r.ok) return r.json();
  const e = new ProviderError(r.status === 429 ? 'rate_limited' : [401, 403].includes(r.status) ? 'auth' : 'provider', `${quien}: ${r.status}`);
  e.espera = Number(r.headers.get('retry-after')) * 1000 || 0; throw e;
}
const groq = (clave, modelo) => ({ nombre: `groq:${modelo}`, async oir({ audio, reference, seg }) {
  const f = new FormData(); f.append('file', new Blob([audio], { type: 'audio/wav' }), 'voz.wav'); f.append('model', modelo); f.append('language', 'en'); f.append('temperature', '0'); f.append('response_format', 'verbose_json');
  // No se le da la frase esperada: si la conociera, «oiría» aciertos que no existen.
  f.append('prompt', 'A restaurant server talks to a guest.');
  const d = await pide('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${clave}` }, body: f }, 'Groq');
  const s = d.segments ?? []; const media = (k, x) => (s.length ? s.reduce((a, y) => a + (y[k] ?? x), 0) / s.length : x);
  const texto = String(d.text ?? '').trim();
  return esFantasma(texto, reference, seg, 1 - media('no_speech_prob', 0)) ? { status: 'silence', text: '' } : desdeTexto(texto, Math.exp(media('avg_logprob', -0.2)));
} });
const gemini = (clave, modelo) => ({ nombre: `gemini:${modelo}`, async oir({ audio, reference, seg }) {
  const d = await pide(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, { method: 'POST', headers: { 'x-goog-api-key': clave, 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Transcribe the English speech exactly as spoken, keeping any mistakes. Output only the words. If there is no speech output NONE.' }, { inlineData: { mimeType: 'audio/wav', data: Buffer.from(audio).toString('base64') } }] }], generationConfig: { temperature: 0, maxOutputTokens: 400 } }) }, 'Gemini');
  const texto = (d.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').trim();
  return /^none\.?$/i.test(texto) || esFantasma(texto, reference, seg) ? { status: 'silence', text: '' } : desdeTexto(texto);
} });

// Transcriptor dedicado de Google: más rápido que un modelo general y con su propio cupo.
const transcriptor = (clave, modelo) => ({ nombre: `gemini:${modelo}`, async oir({ audio, reference, seg }) {
  const d = await pide(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, { method: 'POST', headers: { 'x-goog-api-key': clave, 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Transcribe the English speech exactly as spoken, keeping any mistakes. Output only the words.' }, { inlineData: { mimeType: 'audio/wav', data: Buffer.from(audio).toString('base64') } }] }], generationConfig: { temperature: 0 } }) }, 'Gemini');
  const texto = (d.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join(' ').trim();
  return esFantasma(texto, reference, seg) ? { status: 'silence', text: '' } : desdeTexto(texto);
} });

const mudo = (wav) => { const b = Buffer.from(wav ?? []); if (b.length < 1000 || b.toString('latin1', 0, 4) !== 'RIFF') return false; for (let i = 44; i + 1 < b.length; i += 2) if (Math.abs(b.readInt16LE(i)) > 130) return false; return true; };

export function creaEscucha({ azure, config, reloj = Date.now, extra = null }) {
  const lista = extra ?? [
    azure && { nombre: azure.name, oir: (x) => azure.assess(x) },
    config.groq && groq(config.groq.apiKey, 'whisper-large-v3-turbo'), config.groq && groq(config.groq.apiKey, 'whisper-large-v3'),
    config.gemini && transcriptor(config.gemini.apiKey, 'gemini-transcribe-1'), config.gemini && gemini(config.gemini.apiKey, config.gemini.model),
  ].filter(Boolean);
  if (!lista.length) return null;
  const descansa = new Map();
  return {
    get name() { return lista.find((x) => (descansa.get(x.nombre) ?? 0) <= reloj())?.nombre ?? 'ninguno'; },
    estado: () => lista.map((x) => ({ nombre: x.nombre, activo: (descansa.get(x.nombre) ?? 0) <= reloj() })),
    async assess(x) {
      if (mudo(x.audio)) return { status: 'silence', text: '' }; // Con silencio total, Whisper inventa un «Thank you».
      let ultimo = new ProviderError('network', 'No hay quien escuche ahora.');
      for (const p of lista) {
        if ((descansa.get(p.nombre) ?? 0) > reloj()) continue;
        try { return { ...(await p.oir(x)), proveedor: p.nombre }; }
        catch (e) {
          if (!(e instanceof ProviderError)) throw e;
          ultimo = e; console.error(`[escucha] ${p.nombre}: ${e.code}`);
          descansa.set(p.nombre, reloj() + (e.code === 'auth' ? 6 * 3600e3 : e.code === 'rate_limited' ? Math.min(e.espera || 60e3, 3600e3) : 15e3));
        }
      }
      throw ultimo;
    },
  };
}
