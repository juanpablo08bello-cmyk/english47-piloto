import assert from 'node:assert/strict'; import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { DatabaseSync } from 'node:sqlite'; import { test } from 'node:test';
import { loadConfig } from '../../server/config.js'; import { openStorage } from '../../server/storage/index.js'; import { PASOS, prepararBase } from '../server/base.js'; import { creaApp } from '../server/web.js';
import { buscaSecretos, esperar, revisar, secretosDe, versionEnLinea } from '../../scripts/publicar-ayuda.js';
const carpeta = (t) => { const d = mkdtempSync(join(tmpdir(), 'e47-')); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };

test('publicar: detecta una clave del .env dentro de un archivo y no la muestra', (t) => {
  const d = carpeta(t); const v = secretosDe('PORT=4747\nGROQ_API_KEY="abcd1234efgh5678"\nDATABASE_URL=postgres://u:p@h/db\nAZURE_SPEECH_REGION=eastus-region-1\n'); assert.deepEqual(v, ['abcd1234efgh5678', 'postgres://u:p@h/db']);
  writeFileSync(join(d, 'a.js'), 'const k="abcd1234efgh5678"'); writeFileSync(join(d, 'b.js'), 'nada'); assert.deepEqual(buscaSecretos([join(d, 'a.js'), join(d, 'b.js')], v), [join(d, 'a.js')]);
});
test('publicar: la revisión desde fuera aprueba una web sana y señala lo que falta en una rota', async (t) => {
  const d = carpeta(t); const db = await openStorage({ ...loadConfig({}), storage: 'sqlite', dbPath: ':memory:' }); await prepararBase(db);
  for (const x of ['web/assets', 'web/arte/p', 'web/arte/t', 'medios/voz/ab']) mkdirSync(join(d, x), { recursive: true });
  writeFileSync(join(d, 'web/index.html'), '<div id="app"></div><script src="/assets/a.js"></script>'); writeFileSync(join(d, 'web/version.json'), '{"id":"3.0.0-1"}'); writeFileSync(join(d, 'web/assets/a.js'), '1'); for (const x of ['p/camila-clasico', 't/atardecer']) writeFileSync(join(d, `web/arte/${x}.webp`), 'x'); writeFileSync(join(d, 'medios/voz/indice.txt'), 'ab12\n'); writeFileSync(join(d, 'medios/voz/ab/ab12.mp3'), 'xxxx');
  const s = creaApp({ db, config: { ...loadConfig({}), produccion: true }, servicios: {}, voces: { disponible: false }, estaticos: join(d, 'web'), medios: join(d, 'medios') }); await new Promise((r) => s.listen(0, r)); t.after(() => s.close()); const u = `http://127.0.0.1:${s.address().port}`;
  assert.equal(await versionEnLinea(u), '3.0.0-1'); assert.equal((await fetch(`${u}/api/yo`)).headers.get('x-version'), '3.0.0-1'); assert.deepEqual(await revisar(u), []);
  rmSync(join(d, 'medios/voz/ab/ab12.mp3')); const f = await revisar(u); assert.equal(f.length, 1); assert.match(f[0], /voces/); assert.equal(await versionEnLinea('http://127.0.0.1:1'), undefined); assert.equal(await esperar(async () => false, { max: 30, cada: 10 }), false);
});
test('base: cada paso se aplica una vez, conserva los datos y un paso roto no deja nada a medias', async () => {
  const x = new DatabaseSync(':memory:'); const db = { dialect: 'sqlite', exec: (s) => x.exec(s), prepare: (s) => x.prepare(s) }; await prepararBase(db); x.exec(`INSERT INTO e_perfil VALUES (1, '{}')`); const dos = [...PASOS, ['ALTER TABLE e_perfil ADD COLUMN nota TEXT']]; await prepararBase(db, dos); await prepararBase(db, dos);
  assert.equal(x.prepare('SELECT count(*) n FROM e_perfil').get().n, 1); await assert.rejects(prepararBase(db, [...dos, ['CREATE TABLE e_z (a INTEGER)', 'ESTO NO ES SQL']])); assert.equal(x.prepare(`SELECT count(*) n FROM sqlite_master WHERE name='e_z'`).get().n, 0); assert.equal(x.prepare(`SELECT valor FROM e_global WHERE clave='esquema'`).get().valor, '2');
});
test('oído: el silencio total no se envía a nadie y un audio con voz sí', async () => {
  const { creaEscucha } = await import('../server/escucha.js'); let n = 0; const o = creaEscucha({ config: {}, extra: [{ nombre: 'x', oir: async () => { n++; return { status: 'ok', text: 'hi' }; } }] });
  const wav = (v) => { const b = Buffer.alloc(44 + 3200); b.write('RIFF'); for (let i = 44; i < b.length; i += 2) b.writeInt16LE(v, i); return b; };
  assert.equal((await o.assess({ audio: wav(20) })).status, 'silence'); assert.equal(n, 0); assert.equal((await o.assess({ audio: wav(4000) })).text, 'hi'); assert.equal(n, 1);
});
