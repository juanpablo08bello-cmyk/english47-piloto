// Piezas de scripts/publicar.js que se pueden probar sin publicar.
import { readFileSync } from 'node:fs';
const NOMBRE = /(KEY|SECRET|TOKEN|PASSWORD|DATABASE_URL|CODE)/;
export const secretosDe = (env) => env.split(/\r?\n/).map((l) => /^\s*([A-Z0-9_]+)\s*=\s*(.+?)\s*$/.exec(l)).filter((m) => m && NOMBRE.test(m[1])).map((m) => m[2].replace(/^["']|["']$/g, '')).filter((v) => v.length >= 12);
/** Archivos que contienen alguno de los valores. Devuelve solo nombres, nunca el valor. */
export const buscaSecretos = (archivos, valores) => (valores.length ? archivos.filter((a) => { const t = readFileSync(a, 'latin1'); return valores.some((v) => t.includes(v)); }) : []);

const pide = (u, o = {}) => fetch(u, { cache: 'no-store', signal: AbortSignal.timeout(70_000), ...o });
/** id publicado; null si responde una versión anterior a este sistema; undefined si la web no contesta. */
export async function versionEnLinea(base) {
  try { const r = await pide(`${base}/api/salud`); if (r.status === 404) return null; if (!r.ok) return undefined; return (await r.json()).version || null; } catch { return undefined; }
}
export async function esperar(cond, { max = 20 * 60_000, cada = 10_000 } = {}) { const fin = Date.now() + max; for (;;) { if (await cond()) return true; if (Date.now() + cada > fin) return false; await new Promise((r) => setTimeout(r, cada)); } }

/** Revisión desde fuera, como un teléfono: página, código, imágenes, audio por partes (lo exige iPhone), base y sesión. */
export async function revisar(base) {
  const f = []; const ve = async (nombre, fn) => { for (let i = 0; ; i++) { try { const e = await fn(); if (!e) return; if (i) return void f.push(`✖ ${nombre}: ${e}`); } catch (e) { if (i) return void f.push(`✖ ${nombre}: ${e.message}`); } } };
  let html = ''; await ve('página', async () => { const r = await pide(`${base}/`); html = await r.text(); return r.ok && html.includes('id="app"') ? '' : `estado ${r.status}`; });
  const partes = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]); await ve('código de la app', async () => { if (!partes.length) return 'no hay archivos'; for (const p of partes) { const r = await pide(base + p); if (!r.ok) return `${p} ${r.status}`; } return ''; });
  await ve('imágenes', async () => { for (const p of ['/arte/p/camila-clasico.webp', '/arte/t/atardecer.webp']) { const r = await pide(base + p); if (!r.ok || !/image/.test(r.headers.get('content-type') ?? '')) return `${p} ${r.status}`; } return ''; });
  await ve('voces', async () => { const i = await pide(`${base}/voz/indice.txt`); const n = (await i.text()).split(/\s+/)[0]; const r = await pide(`${base}/voz/${n.slice(0, 2)}/${n}.mp3`, { headers: { Range: 'bytes=0-1' } }); return r.status === 206 ? '' : `estado ${r.status}`; });
  await ve('base de datos', async () => { const r = await pide(`${base}/api/salud`); const d = await r.json(); return r.ok && d.ok ? '' : `estado ${r.status}`; });
  await ve('sesión', async () => { const r = await pide(`${base}/api/yo`); return r.status === 401 ? '' : `estado ${r.status}`; });
  return f;
}
