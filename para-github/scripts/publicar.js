// Publica la app de principio a fin y no termina hasta comprobar que la versión nueva responde en línea.
//   npm run publicar                prueba, compila, sube, espera a Render, comprueba y, si algo va mal, vuelve atrás sola
//   npm run publicar -- --simular   todo menos subir
//   npm run publicar -- --rapido    sin las pruebas de navegador (solo para cambios mínimos de texto)
//   npm run publicar -- --volver    deshace la última publicación
//   npm run publicar -- --estado    qué versión hay en línea
// Necesita `gh auth login` una vez en este computador. Nunca sube .env, data/ ni node_modules.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buscaSecretos, esperar, revisar, secretosDe, versionEnLinea } from './publicar-ayuda.js';

const REPO = 'juanpablo08bello-cmyk/english47-piloto'; const URL_APP = 'https://english47-piloto.onrender.com';
const COPIA = resolve('data', 'publicado'); const DEST = join(COPIA, 'para-github'); // En D:, junto al proyecto: con las voces pesa cientos de MB.
const op = new Set(process.argv.slice(2)); const run = (cmd, args, cwd = '.', o = {}) => spawnSync(cmd, args, { cwd, stdio: o.ver ? 'inherit' : 'pipe', shell: ['npm', 'npx'].includes(cmd), encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, ...o.env } });
const paso = (t) => console.log(`[publicar] ${t}`); const falla = (t, r) => { if (r) console.error(`${r.stdout ?? ''}${r.stderr ?? ''}`.split('\n').filter((x) => /✖|Error|error|fail|ERROR|›/.test(x)).slice(-25).join('\n')); console.error(`[publicar] ALTO: ${t}`); process.exit(1); };
const git = (...a) => run('git', a, COPIA); const debe = (r, t) => { if (r.status !== 0) falla(t, r); return r.stdout.trim(); };
const YO = ['-c', 'user.name=english47-local', '-c', 'user.email=local@english47.invalid', '-c', 'core.autocrlf=false'];

function traer() {
  if (!existsSync(join(COPIA, '.git'))) { rmSync(COPIA, { recursive: true, force: true }); debe(run('gh', ['repo', 'clone', REPO, COPIA]), 'no pude bajar el repositorio (¿gh auth login?).'); }
  debe(git('fetch', 'origin', 'main'), 'no pude leer GitHub.'); debe(git('reset', '--hard', 'origin/main'), 'no pude preparar la copia.'); debe(git('clean', '-fdq'), 'no pude limpiar la copia.');
}
const idDe = () => { try { return JSON.parse(readFileSync(join(DEST, 'app/web/dist/version.json'), 'utf8')).id; } catch { return null; } };
const subir = () => debe(git('push', 'origin', 'HEAD:main'), 'no se pudo subir a GitHub.');
async function volver() {
  debe(git(...YO, 'revert', '--no-edit', 'HEAD'), 'no pude deshacer el último cambio.'); const id = idDe(); subir(); paso(`vuelvo a la versión ${id ?? '2.x'}; espero a Render…`);
  const ok = await esperar(async () => (await versionEnLinea(URL_APP)) === id); if (!ok) falla('la vuelta atrás está subida, pero no la veo en línea todavía. Mira Render.'); paso('la versión anterior está otra vez en línea.');
}

if (op.has('--estado')) { const v = await versionEnLinea(URL_APP); paso(v === undefined ? 'la web no responde.' : `en línea: ${v ?? '2.x (anterior al sistema de versiones)'}`); process.exit(0); }
if (op.has('--volver')) { traer(); await volver(); process.exit(0); }

const simular = op.has('--simular');
if (!simular && run('git', ['status', '--porcelain']).stdout.trim()) falla('hay cambios sin guardar en git. Cada versión publicada tiene que salir de un commit.');
if (!existsSync('app/medios/voz/indice.txt')) falla('faltan las voces: ejecuta app/grabar-voces.py.');
const mensaje = run('git', ['log', '-1', '--format=%B']).stdout.trim();
const f = new Date(); const dos = (n) => String(n).padStart(2, '0'); const VERSION = `${JSON.parse(readFileSync('package.json', 'utf8')).version}-${f.getFullYear()}${dos(f.getMonth() + 1)}${dos(f.getDate())}.${dos(f.getHours())}${dos(f.getMinutes())}`;

paso(`versión ${VERSION}`); paso('1/6 pruebas del servidor'); let r = run('npm', ['test']); if (r.status !== 0) falla('fallan pruebas del servidor; no se publica.', r);
paso('2/6 compilando la app'); r = run('npm', ['run', 'check'], 'app/web'); if (r.status !== 0) falla('la app tiene errores de código.', r); r = run('npx', ['vite', 'build'], 'app/web', { env: { E47_VERSION: VERSION } }); if (r.status !== 0) falla('la compilación falló.', r);
if (op.has('--rapido')) paso('3/6 pruebas de navegador: omitidas'); else { paso('3/6 pruebas de navegador (unos 4 min)'); r = run('npx', ['playwright', 'test', '--reporter=line'], 'app/web', { env: existsSync('D:/playwright') ? { PLAYWRIGHT_BROWSERS_PATH: 'D:/playwright' } : {} }); if (r.status !== 0) falla('fallan pruebas de navegador; no se publica.', r); }

paso('4/6 preparando los archivos'); traer();
for (const d of ['server', 'content', 'scripts', 'test']) { rmSync(join(DEST, d), { recursive: true, force: true }); cpSync(d, join(DEST, d), { recursive: true }); }
for (const d of ['web', 'app']) rmSync(join(DEST, d), { recursive: true, force: true });
for (const d of ['server', 'test', 'medios', 'web/dist']) cpSync(join('app', d), join(DEST, 'app', d), { recursive: true });
for (const x of ['package.json', 'package-lock.json', 'README.md', 'PILOTO.md', 'POSTGRES.md', 'VOZ.md', 'REVISION.md', 'CHANGELOG.md', 'PARA_EL_PRIMO.md']) if (existsSync(x)) cpSync(x, join(DEST, x));
// El repositorio es público: si una clave del .env apareciera en cualquier archivo, no sale de aquí.
const archivos = []; const anda = (d) => { for (const x of readdirSync(d, { withFileTypes: true })) { if (x.name === 'medios' || x.name === '.git') continue; const p = join(d, x.name); if (x.isDirectory()) anda(p); else if (statSync(p).size < 5e6) archivos.push(p); } }; anda(DEST);
const mal = buscaSecretos(archivos, secretosDe(existsSync('.env') ? readFileSync('.env', 'utf8') : '')); if (mal.length) falla(`hay una clave secreta dentro de: ${mal.join(', ')}`);
debe(git('-c', 'core.autocrlf=false', 'add', '-A'), 'no pude preparar el envío.'); debe(git(...YO, 'commit', '-q', '-m', `${mensaje}\n\nVersión publicada: ${VERSION}`), 'el commit falló.');
if (simular) { paso(`simulado: todo listo (${git('show', '--stat', '--format=', 'HEAD').stdout.trim().split('\n').at(-1).trim()}). No se subió nada.`); process.exit(0); }

paso('5/6 subiendo; Render instala la versión nueva (2-15 min)'); subir();
const ok = await esperar(async () => (await versionEnLinea(URL_APP)) === VERSION);
if (!ok) {
  if ((await versionEnLinea(URL_APP)) === undefined) { paso('la web no responde: vuelvo atrás.'); await volver(); }
  falla('Render no arrancó la versión nueva; sigue en línea la anterior. Lo más probable la primera vez: falta el permiso de app/server/permiso.sql en Supabase.');
}
paso('6/6 comprobando la web desde fuera'); const fallos = await revisar(URL_APP);
if (fallos.length) { console.error(fallos.join('\n')); paso('la versión nueva no pasa la revisión: vuelvo atrás.'); await volver(); process.exit(1); }
paso(`LISTO: ${VERSION} en ${URL_APP}. Los teléfonos se actualizan solos al abrirla o al volver a ella.`);
