// Prueba manual con Azure real: la app habla, se baja a 16 kHz y se califica. Gasta unos segundos del plan gratuito.
import { loadConfig, loadDotEnv } from '../../server/config.js';
import { createVoiceServices } from '../../server/voice/index.js';
import { nivelar } from '../server/audio.js';
import { calificarFrase, calificarRespuesta } from '../server/calificar.js';
loadDotEnv(); const s = createVoiceServices(loadConfig());
const a16 = (w) => { const n = Math.floor((w.length - 44) / 2); const m = Math.floor(n / 1.5); const b = Buffer.alloc(44 + m * 2); w.copy(b, 0, 0, 44); b.writeUInt32LE(36 + m * 2, 4); b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.write('data', 36); b.writeUInt32LE(m * 2, 40); for (let i = 0; i < m; i++) b.writeInt16LE(w.readInt16LE(44 + Math.floor(i * 1.5) * 2), 44 + i * 2); return b; };
const di = async (t) => a16(nivelar((await s.tts.speak({ text: t })).audio));
const t0 = Date.now(); const audio = await di('Do you have a reservation?'); const t1 = Date.now();
const r = calificarFrase('Do you have a reservation?', await s.pronunciation.assess({ audio, reference: 'Do you have a reservation?' })); console.log('voz', t1 - t0, 'ms; revisión', Date.now() - t1, 'ms; nota', r.nota, r.estrellas, r.palabras.map((w) => w.p).join(','));
for (const dicho of ['Of course, I bring you the check now.', 'I love playing football.']) {
  const e = await s.pronunciation.assess({ audio: await di(dicho), reference: '' }); const t2 = Date.now(); let j = null;
  try { j = await s.judge?.grade({ guest: 'Can we get the check?', goal: 'Dile que ya la traes', models: ["Sure, I'll bring the check right away."], said: e.text }); } catch (x) { console.log('juez', x.message); }
  const c = calificarRespuesta(["Sure, I'll bring the check right away."], e, j); console.log(dicho, '→', c.estrellas, c.bien, c.corregida, c.errores, 'juez', Date.now() - t2, 'ms');
}
