// Voces de la app: Azure, con volumen parejo y caché en disco (la misma frase no se paga dos veces).
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Sube la voz a un nivel fuerte y constante sin saturar (WAV PCM de 16 bits con cabecera estándar). */
export function nivelar(wav, objetivo = 0.22) {
  const at = wav.indexOf('data', 12, 'ascii');
  if (at < 0) return wav;
  const ini = at + 8; const n = Math.floor((wav.length - ini) / 2);
  let pico = 0; for (let i = 0; i < n; i++) pico = Math.max(pico, Math.abs(wav.readInt16LE(ini + i * 2)));
  if (pico < 200) return wav;
  let s = 0; let c = 0; for (let i = 0; i < n; i++) { const v = wav.readInt16LE(ini + i * 2); if (Math.abs(v) > pico * 0.08) { s += v * v; c++; } }
  const g = Math.min(8, (objetivo * 32768) / Math.sqrt(s / c));
  const out = Buffer.from(wav);
  for (let i = 0; i < n; i++) { const x = (wav.readInt16LE(ini + i * 2) / 32768) * g; const a = Math.abs(x); const y = a < 0.7 ? x : Math.sign(x) * (0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28)); out.writeInt16LE(Math.round(y * 32767), ini + i * 2); }
  return out;
}

export function creaVoces({ tts, carpeta, max = 4000 }) {
  const enCurso = new Map(); let escrituras = 0;
  async function podar() {
    const fs = await readdir(carpeta); if (fs.length <= max) return;
    const con = await Promise.all(fs.map(async (f) => [f, (await stat(join(carpeta, f))).mtimeMs]));
    for (const [f] of con.sort((a, b) => a[1] - b[1]).slice(0, fs.length - Math.floor(max * 0.8))) await unlink(join(carpeta, f)).catch(() => {});
  }
  return {
    disponible: Boolean(tts),
    /** Devuelve { audio, nuevo }: `nuevo` indica que hubo gasto y hay que anotarlo. */
    async decir({ texto, voz, ritmo }) {
      const k = createHash('sha256').update(`${voz}|${ritmo}|${texto}`).digest('hex'); const ruta = carpeta && join(carpeta, `${k}.wav`);
      if (ruta) { try { return { audio: await readFile(ruta), nuevo: false }; } catch { /* no está en caché */ } }
      if (enCurso.has(k)) return { audio: await enCurso.get(k), nuevo: false };
      const tarea = (async () => {
        const audio = nivelar((await tts.speak({ text: texto, azure: voz, rate: ritmo })).audio);
        if (ruta) { try { await mkdir(carpeta, { recursive: true }); await writeFile(ruta, audio); if (++escrituras % 200 === 0) await podar(); } catch { /* sin disco: sigue sin caché */ } }
        return audio;
      })();
      enCurso.set(k, tarea);
      try { return { audio: await tarea, nuevo: true }; } finally { enCurso.delete(k); }
    },
  };
}
