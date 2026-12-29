// Servidor HTTP: rutas, sesión, límites y archivos. Las reglas viven en nucleo.js.
import { createServer } from 'node:http';
import { createReadStream, readFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { extname, join, normalize as limpiarRuta, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import * as cuentas from '../../server/auth.js';
import { tx } from '../../server/db.js';
import { checkLimit, logUsage, usageReport } from '../../server/voice/index.js';
import { ProviderError } from '../../server/voice/providers.js';
import { pilotWavSeconds } from '../../server/voice/wav.js';
import { AZURE_VOICES } from '../../content/mesas.js';
import * as n from './nucleo.js';
import { calificarFrase, calificarRespuesta } from './calificar.js';
import { desdeTexto, esFantasma } from './escucha.js';
import { DICCIONARIO, tarjeta } from './catalogo.js';
import { urlVoz } from './voces-grabadas.js';
import { ARTICULOS, PERSONAS, ofertaDe } from './tienda.js';
import { dibujoExacto } from './imagenes.js';
import { isValidTimeZone, localDate, weekStart } from './fechas.js';

const { Fallo } = n;
const COOKIE = 'e47n'; const MES = 60 * 60 * 24 * 30;
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.mjs': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream', '.txt': 'text/plain; charset=utf-8' };
const CSP = "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self' blob: 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

async function cuerpo(req, max) {
  const trozos = []; let t = 0;
  for await (const c of req) { t += c.length; if (t > max) throw new Fallo(413, 'grande', 'El envío es demasiado grande.'); trozos.push(c); }
  return Buffer.concat(trozos);
}
/** Límite por ventana en memoria: basta para un solo servidor. */
function freno(max, ms) {
  const m = new Map();
  return (k, t) => { if (m.size > 5000) m.clear(); const x = m.get(k); if (!x || t - x.t > ms) { m.set(k, { t, n: 1 }); return true; } return ++x.n <= max; };
}

/** La versión la escribe la compilación en dist/version.json; el teléfono la compara con la suya para actualizarse solo. */
const leeVersion = (dir) => { try { return JSON.parse(readFileSync(join(dir, 'version.json'), 'utf8')).id; } catch { return ''; } };

export function creaApp({ db, config, servicios, voces, estaticos, medios = null, reloj = Date.now, altasHora = 20 }) {
  const intentos = cuentas.createLoginLimiter(); const altas = freno(altasHora, 3600e3); const ritmoVoz = freno(40, 60e3); const ritmoAudio = freno(150, 60e3);
  const fija = config.produccion ? leeVersion(estaticos) : ''; const version = () => fija || leeVersion(estaticos);
  const rutas = [];
  const ruta = (metodo, patron, fn, op = {}) => rutas.push({ metodo, re: new RegExp(`^${patron.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`), fn, ...op });
  const cookie = (tok, edad = MES) => `${COOKIE}=${tok}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${edad}${config.cookieSecure ? '; Secure' : ''}`;
  const global = async (k) => (await db.prepare('SELECT valor FROM e_global WHERE clave=?').get(k))?.valor ?? null;
  const ponGlobal = (k, v) => db.prepare('INSERT INTO e_global (clave,valor) VALUES (?,?) ON CONFLICT (clave) DO UPDATE SET valor=excluded.valor').run(k, v);

  ruta('GET', '/api/salud', async () => { await db.prepare('SELECT 1 AS ok').get(); return { ok: true, version: version(), voz: Boolean(servicios.pronunciation) }; }, { libre: true });

  // ── Entrar ──
  ruta('POST', '/api/entrar', async ({ b, ip, res, t }) => {
    const usuario = String(b.usuario ?? '').trim().toLowerCase(); const k = `${ip}|${usuario}`;
    if (intentos.blocked(k, t)) throw new Fallo(429, 'espera', 'Demasiados intentos. Espera 15 minutos.');
    const u = await db.prepare('SELECT * FROM users WHERE username=? AND active=1').get(usuario);
    if (!u || !cuentas.verifyPassword(String(b.clave ?? ''), u.password_hash)) { intentos.fail(k, t); throw new Fallo(401, 'datos', 'El usuario o la contraseña no coinciden.'); }
    intentos.clear(k); res.setHeader('Set-Cookie', cookie(await cuentas.createSession(db, u.id, t)));
    return { ok: true };
  }, { libre: true });
  const invitacion = async (codigo, t) => {
    const enlace = await global('enlace');
    if (enlace && codigo === enlace) return { sirve: true, grupo: true, para: null };
    const i = await cuentas.inspectInvitation(db, codigo, t); return { sirve: i.valid, grupo: false, para: i.label };
  };
  ruta('GET', '/api/invitacion/:codigo', async ({ p, t, ip }) => { if (!altas(`v${ip}`, t)) throw new Fallo(429, 'espera', 'Demasiados intentos. Espera un momento.'); return invitacion(p.codigo, t); }, { libre: true });
  ruta('POST', '/api/unirse', async ({ b, t, ip, res }) => {
    if (!altas(ip, t)) throw new Fallo(429, 'espera', 'Demasiados intentos. Espera una hora.');
    const inv = await invitacion(String(b.codigo ?? ''), t);
    if (!inv.sirve) throw new Fallo(400, 'invitacion', 'El enlace no es válido o ya se usó. Pide uno nuevo.');
    const r = await tx(db, async () => {
      let codigo = b.codigo;
      if (inv.grupo) { const c = await cuentas.createInvitation(db, { label: 'enlace del grupo' }, t); if (!c.ok) return c; codigo = c.code; }
      const alta = await cuentas.redeemInvitation(db, { code: codigo, username: b.usuario, displayName: b.nombre, password: b.clave }, t);
      // Un alta fallida no debe dejar ocupada una plaza.
      if (!alta.ok && inv.grupo) await db.prepare('DELETE FROM invitations WHERE used_by IS NULL AND label=?').run('enlace del grupo');
      if (alta.ok && typeof b.zona === 'string' && isValidTimeZone(b.zona)) await db.prepare('UPDATE users SET timezone=? WHERE id=?').run(b.zona, alta.userId);
      return alta;
    });
    if (!r.ok) throw new Fallo(400, r.code, r.message);
    res.setHeader('Set-Cookie', cookie(await cuentas.createSession(db, r.userId, t)));
    return { ok: true };
  }, { libre: true });
  ruta('POST', '/api/salir', async ({ tok, res }) => { await cuentas.destroySession(db, tok); res.setHeader('Set-Cookie', cookie('', 0)); return { ok: true }; }, { libre: true });
  ruta('POST', '/api/clave', async ({ u, b, t, res }) => {
    const k = `clave|${u.id}`; if (intentos.blocked(k, t)) throw new Fallo(429, 'espera', 'Demasiados intentos. Espera 15 minutos.');
    if (!cuentas.verifyPassword(String(b.actual ?? ''), u.password_hash)) { intentos.fail(k, t); throw new Fallo(400, 'datos', 'La contraseña actual no coincide.'); }
    if (String(b.nueva ?? '').length < 8) throw new Fallo(400, 'corta', 'La contraseña nueva necesita al menos 8 caracteres.');
    await cuentas.setPassword(db, u.id, String(b.nueva)); res.setHeader('Set-Cookie', cookie(await cuentas.createSession(db, u.id, t))); return { ok: true };
  });

  // ── Aprender ──
  ruta('GET', '/api/yo', ({ u, t }) => n.estado(db, u, t));
  ruta('POST', '/api/empezar', ({ u, b }) => n.empezar(db, u, b));
  ruta('GET', '/api/ruta', async ({ u }) => ({ unidades: n.ruta(await n.perfil(db, u.id)) }));
  ruta('GET', '/api/leccion/:id', async ({ u, p }) => n.leccion(await n.perfil(db, u.id), p.id));
  ruta('POST', '/api/leccion/:id', ({ u, p, b, t }) => n.terminarLeccion(db, u, p.id, b, t));
  ruta('GET', '/api/temas', async ({ u }) => ({ temas: await n.listaTemas(db, u) }));
  ruta('GET', '/api/repaso', ({ u, t, q }) => n.repaso(db, u, t, { tema: q.get('tema') }));
  ruta('POST', '/api/repaso', ({ u, b, t }) => n.terminarRepaso(db, u, b, t));
  ruta('GET', '/api/cadena', ({ u, t }) => n.cadena(db, u, t));
  ruta('POST', '/api/cadena', ({ u, b, t }) => n.decirCadena(db, u, String(b.id), Boolean(b.recordada), t));
  const diccionario = { tablas: DICCIONARIO.map((x) => ({ ...x, filas: x.filas.map((f) => ({ ...f, img: dibujoExacto(f.en ?? f.present), voz: urlVoz(f.en ?? f.present) })) })) };
  ruta('GET', '/api/diccionario', () => diccionario, { cache: 3600 });
  ruta('POST', '/api/favorita', ({ u, b }) => n.favorita(db, u, b.id, Boolean(b.si)));

  // ── Mesas ──
  ruta('GET', '/api/salas', async ({ u }) => n.salas(await n.perfil(db, u.id)));
  ruta('POST', '/api/mesa', ({ u, b, t }) => n.abrirMesa(db, u, b, t));
  ruta('POST', '/api/mesa/:id/seguir', ({ u, p, b }) => n.anotarTurno(db, u, p.id, Number(b.turno), { seguir: true }));
  ruta('POST', '/api/mesa/:id/cerrar', ({ u, p, t }) => n.cerrarMesa(db, u, p.id, t));

  // ── Voz del alumno ──
  /** Contra qué se califica lo decide siempre el servidor. */
  async function objetivo(u, q) {
    const tipo = q.get('tipo'); const id = String(q.get('id') ?? ''); const turno = Number(q.get('turno'));
    const frase = tipo === 'tarjeta' ? tarjeta(id)?.en ?? null : null;
    const libre = tipo === 'libre' ? n.modelosDe(id) : tipo === 'mesa' ? await n.turnoMesa(db, u, id, turno) : null;
    if (!frase && !libre) throw new Fallo(404, 'no_existe', 'Esa frase ya no está disponible.');
    return { tipo, id, turno, frase, libre };
  }
  async function califica(u, { tipo, id, turno, frase, libre }, e, t) {
    let r;
    if (frase) r = calificarFrase(frase, e);
    else {
      let juez = null;
      if (servicios.judge && e.text && !(await checkLimit(db, config, u, 'judge', t))) {
        try { juez = await servicios.judge.grade({ guest: libre.cliente, goal: libre.meta, models: libre.modelos, said: e.text }); await logUsage(db, u, 'judge', servicios.judge.name, juez.tokens, 'tokens', t); }
        catch (err) { if (!(err instanceof ProviderError)) throw err; }
      }
      r = calificarRespuesta(libre.modelos, e, juez);
    }
    await n.sumarVoz(db, u.id);
    if (tipo === 'mesa') await n.anotarTurno(db, u, id, turno, { estrellas: r.estrellas });
    return { ...r, soloTexto: Boolean(e.soloTexto) };
  }
  ruta('POST', '/api/voz', async ({ u, req, q, t }) => {
    if (!ritmoVoz(u.id, t)) throw new Fallo(429, 'espera', 'Vas muy rápido. Espera unos segundos.');
    const audio = await cuerpo(req, 960044); const seg = pilotWavSeconds(audio);
    if (seg < 0.3) throw new Fallo(400, 'audio', 'La grabación quedó muy corta. Inténtalo otra vez.');
    const o = await objetivo(u, q);
    if (!servicios.pronunciation || await checkLimit(db, config, u, 'stt', t)) throw new Fallo(503, 'sin_voz', 'Tu teléfono revisará esta frase.');
    let e;
    try { e = await servicios.pronunciation.assess({ audio, reference: o.frase ?? '', seg }); await logUsage(db, u, 'stt', e.proveedor ?? servicios.pronunciation.name, seg, 'seconds', t); }
    catch (err) { if (!(err instanceof ProviderError)) throw err; throw new Fallo(503, 'sin_voz', 'Tu teléfono revisará esta frase.'); }
    return e.status === 'silence' || !e.text?.trim() ? { silencio: true } : califica(u, o, e, t);
  }, { crudo: true });
  // Respaldo: el teléfono ya reconoció la voz y solo manda el texto.
  ruta('POST', '/api/voz/texto', async ({ u, b, q, t }) => {
    if (!ritmoVoz(u.id, t)) throw new Fallo(429, 'espera', 'Vas muy rápido. Espera unos segundos.');
    const texto = String(b.texto ?? '').slice(0, 300).trim(); const o = await objetivo(u, q);
    return esFantasma(texto, o.frase ?? '', 30, 0.5) ? { silencio: true } : califica(u, o, desdeTexto(texto, 0.75), t);
  });

  // ── Voz de la app ──
  ruta('GET', '/api/audio', async ({ u, q, t, res }) => {
    if (!voces.disponible) throw new Fallo(503, 'sin_audio', 'Usa la voz del teléfono.');
    const texto = String(q.get('t') ?? '').trim(); const voz = AZURE_VOICES.has(q.get('v')) ? q.get('v') : 'en-US-AvaNeural'; const ritmo = q.get('r') === 'lenta' ? '-35%' : '-8%';
    if (!texto || texto.length > 260) throw new Fallo(400, 'texto', 'Ese texto no se puede leer.');
    if (!ritmoAudio(u.id, t)) throw new Fallo(429, 'espera', 'Espera unos segundos.');
    if (await checkLimit(db, config, u, 'tts', t)) throw new Fallo(429, 'tope', 'Usa la voz del teléfono.');
    try {
      const { audio, nuevo } = await voces.decir({ texto, voz, ritmo });
      if (nuevo) await logUsage(db, u, 'tts', 'azure', texto.length, 'chars', t);
      res.setHeader('Cache-Control', 'private, max-age=604800'); return { binario: audio, tipo: 'audio/wav' };
    } catch (err) { if (err instanceof ProviderError) throw new Fallo(503, 'sin_audio', 'Usa la voz del teléfono.'); throw err; }
  });

  // ── Persona, tienda, ajustes ──
  ruta('GET', '/api/ranking', ({ u, t }) => n.ranking(db, u, t));
  ruta('GET', '/api/tienda', ({ u, t }) => ({ articulos: ARTICULOS, personas: PERSONAS, oferta: ofertaDe(weekStart(localDate(t, u.timezone))) }));
  ruta('POST', '/api/tienda', ({ u, b, t }) => n.comprar(db, u, String(b.id), t));
  ruta('POST', '/api/persona', ({ u, b }) => n.vestir(db, u, b));
  ruta('POST', '/api/ajustes', async ({ u, b }) => {
    const nombre = b.nombre === undefined ? null : String(b.nombre).trim();
    if (nombre !== null) { if (nombre.length < 2 || nombre.length > 40) throw new Fallo(400, 'nombre', 'El nombre necesita de 2 a 40 letras.'); await db.prepare('UPDATE users SET display_name=? WHERE id=?').run(nombre, u.id); }
    if (b.zona !== undefined) { if (typeof b.zona !== 'string' || !isValidTimeZone(b.zona)) throw new Fallo(400, 'zona', 'Esa zona horaria no existe.'); await db.prepare('UPDATE users SET timezone=? WHERE id=?').run(b.zona, u.id); }
    return n.ajustar(db, u, b);
  });

  // ── Administración ──
  const admin = { admin: true };
  ruta('GET', '/api/admin', async ({ t }) => {
    const us = await db.prepare('SELECT id, username, display_name, role, active FROM users ORDER BY id').all();
    const ev = new Map((await db.prepare('SELECT user_id, SUM(xp) xp, MAX(dia) dia FROM e_eventos GROUP BY user_id').all()).map((r) => [r.user_id, r]));
    return { escucha: servicios.pronunciation?.estado?.() ?? [], enlace: await global('enlace'), plazas: cuentas.MAX_STUDENTS, uso: await usageReport(db, config, t), alumnos: us.map((x) => ({ id: x.id, usuario: x.username, nombre: x.display_name, admin: x.role === 'admin', activo: Boolean(x.active), xp: Number(ev.get(x.id)?.xp ?? 0), ultimo: ev.get(x.id)?.dia ?? null })) };
  }, admin);
  ruta('POST', '/api/admin/enlace', async () => { const e = randomBytes(6).toString('base64url'); await ponGlobal('enlace', e); return { enlace: e }; }, admin);
  ruta('POST', '/api/admin/alumno/:id', async ({ u, p, b }) => {
    const id = Number(p.id); if (id === u.id) throw new Fallo(400, 'propia', 'No puedes cambiar tu propia cuenta desde aquí.');
    if (!(await db.prepare('SELECT 1 AS x FROM users WHERE id=?').get(id))) throw new Fallo(404, 'no_existe', 'Esa cuenta no existe.');
    if (b.accion === 'clave') { const c = cuentas.temporaryPassword(); await cuentas.setPassword(db, id, c); return { clave: c }; }
    if (b.accion === 'activar' && await cuentas.activeStudents(db) >= cuentas.MAX_STUDENTS) throw new Fallo(409, 'lleno', 'No quedan plazas libres.');
    if (['activar', 'pausar'].includes(b.accion)) { await db.prepare('UPDATE users SET active=? WHERE id=?').run(b.accion === 'activar' ? 1 : 0, id); if (b.accion === 'pausar') await db.prepare('DELETE FROM sessions WHERE user_id=?').run(id); return { ok: true }; }
    throw new Fallo(400, 'accion', 'Acción desconocida.');
  }, admin);

  const memoria = new Map();
  async function archivo(req, res, camino) {
    let rel; try { rel = limpiarRuta(decodeURIComponent(camino)).replace(/^([/\\])+/, ''); } catch { rel = ''; }
    if (rel.split(sep).includes('..')) rel = '';
    if (!extname(rel)) rel = 'index.html';
    // Voces y reconocedor (cientos de MB): salen del disco por partes, nunca se guardan en memoria, y no pasan por el empaquetador.
    if (medios && (rel.startsWith(`voz${sep}`) || rel.startsWith(`modelos${sep}`))) {
      const ruta = join(medios, rel); let st; try { st = await stat(ruta); if (!st.isFile()) throw 0; } catch { res.writeHead(404); return res.end(); }
      // Safari de iPhone pide el audio por rangos («bytes=0-1» primero) y no lo toca si no recibe un 206.
      const cab = { 'Content-Type': TIPOS[extname(rel)] ?? 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=31536000, immutable' };
      const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? ''); let a = 0; let z = st.size - 1;
      if (m && (m[1] || m[2])) {
        if (m[1]) { a = Number(m[1]); if (m[2]) z = Math.min(z, Number(m[2])); } else a = Math.max(0, st.size - Number(m[2]));
        if (a > z) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
        res.writeHead(206, { ...cab, 'Content-Range': `bytes ${a}-${z}/${st.size}`, 'Content-Length': z - a + 1 });
      } else res.writeHead(200, { ...cab, 'Content-Length': st.size });
      if (req.method === 'HEAD') return res.end(); return createReadStream(ruta, { start: a, end: z }).on('error', () => res.destroy()).pipe(res);
    }
    let f = memoria.get(rel);
    if (!f) {
      try { const datos = await readFile(join(estaticos, rel)); const ext = extname(rel); f = { datos, tipo: TIPOS[ext] ?? 'application/octet-stream', gz: ['.html', '.js', '.css', '.svg', '.json', '.webmanifest'].includes(ext) ? gzipSync(datos) : null }; if (config.produccion) memoria.set(rel, f); }
      catch { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('No encontrado'); return; }
    }
    const gz = f.gz && /gzip/.test(req.headers['accept-encoding'] ?? '');
    res.writeHead(200, { 'Content-Type': f.tipo, 'Cache-Control': rel.startsWith(`assets${sep}`) ? 'public, max-age=31536000, immutable' : ['.html', '.js', '.json', '.webmanifest'].includes(extname(rel)) ? 'no-cache' : 'public, max-age=86400', 'Content-Length': (gz ? f.gz : f.datos).length, ...(gz ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' } : {}) });
    res.end(req.method === 'HEAD' ? undefined : gz ? f.gz : f.datos);
  }

  return createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Version', version()); res.setHeader('Referrer-Policy', 'same-origin'); res.setHeader('Content-Security-Policy', CSP); res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()');
    const url = new URL(req.url, 'http://x');
    const json = (estado, d, extra = {}) => { const txt = JSON.stringify(d); const gz = txt.length > 1400 && /gzip/.test(req.headers['accept-encoding'] ?? ''); res.writeHead(estado, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...(gz ? { 'Content-Encoding': 'gzip' } : {}), ...extra }); res.end(gz ? gzipSync(txt) : txt); };
    try {
      if (!url.pathname.startsWith('/api/')) { if (!['GET', 'HEAD'].includes(req.method)) return json(405, { codigo: 'metodo' }); return await archivo(req, res, url.pathname); }
      const t = reloj(); let p; const r = rutas.find((x) => x.metodo === req.method && (p = x.re.exec(url.pathname)));
      if (!r) throw new Fallo(404, 'no_existe', 'Esa dirección no existe.');
      if (req.method === 'POST') { const o = req.headers.origin; if (o && new URL(o).host !== req.headers.host) throw new Fallo(403, 'origen', 'Petición no permitida.'); }
      const tok = (req.headers.cookie ?? '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
      const u = r.libre ? null : await cuentas.userFromToken(db, tok, t);
      if (!r.libre && !u) throw new Fallo(401, 'sesion', 'Vuelve a entrar para seguir.');
      if (r.admin && u.role !== 'admin') throw new Fallo(403, 'permiso', 'Solo para administradores.');
      let b = {};
      if (req.method === 'POST' && !r.crudo) { const c = await cuerpo(req, 60000); try { b = c.length ? JSON.parse(c) : {}; } catch { throw new Fallo(400, 'json', 'No entendimos el envío.'); } if (!b || typeof b !== 'object') b = {}; }
      const ip = config.produccion ? String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress).split(',')[0].trim() : req.socket.remoteAddress;
      const d = await r.fn({ req, res, b, p: p.groups ?? {}, q: url.searchParams, u, t, tok, ip });
      if (d?.binario) { res.writeHead(200, { 'Content-Type': d.tipo, 'Content-Length': d.binario.length }); return res.end(d.binario); }
      json(200, d, r.cache ? { 'Cache-Control': `private, max-age=${r.cache}` } : {});
    } catch (err) {
      if (res.headersSent) return res.destroy();
      if (err instanceof Fallo) return json(err.estado, { codigo: err.codigo, mensaje: err.message });
      if (err instanceof URIError || err.code === 'ERR_INVALID_URL') return json(400, { codigo: 'direccion', mensaje: 'Dirección no válida.' });
      console.error('[error]', req.method, url.pathname, err); json(500, { codigo: 'interno', mensaje: 'Algo falló de nuestro lado. Inténtalo otra vez.' });
    }
  });
}
