import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../../server/db.js';
import { loadConfig } from '../../server/config.js';
import { createInvitation } from '../../server/auth.js';
import { prepararBase } from '../server/base.js';
import { creaApp } from '../server/web.js';
import { avanzarCadena, eslabon, racha, repasar } from '../server/memoria.js';
import { LECCIONES, TARJETAS, TEMAS, tarjeta } from '../server/catalogo.js';
import { pasosLeccion } from '../server/nucleo.js';
import { calificarFrase, calificarRespuesta } from '../server/calificar.js';
import { ARTICULO, PERSONA_INICIAL, ofertaDe, personaDe } from '../server/tienda.js';
import { dibujo } from '../server/imagenes.js';

const DIA = 86400000; const T0 = Date.UTC(2027, 0, 4, 17);
const wav = (s = 1) => { const n = s * 32000; const b = Buffer.alloc(44 + n); b.write('RIFF'); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n, 40); return b; };
const eco = (texto, p = 92) => ({ status: 'ok', text: texto, lexical: texto, score: p, accuracy: p, fluency: p, prosody: p, words: texto.split(' ').map((word) => ({ word, accuracy: p, error: 'None' })) });

async function monta(t) {
  const db = openDb(':memory:'); await prepararBase(db);
  const reloj = { t: T0 }; let dice = null;
  const servicios = { pronunciation: { name: 'prueba', assess: async ({ reference }) => (dice === null ? { status: 'silence' } : eco(dice || reference)) }, judge: null };
  const s = creaApp({ db, config: { ...loadConfig({}), produccion: false }, servicios, voces: { disponible: false }, estaticos: '.', reloj: () => reloj.t });
  await new Promise((r) => s.listen(0, r)); t.after(() => { s.closeAllConnections(); s.close(); });
  const base = `http://127.0.0.1:${s.address().port}`;
  const cliente = () => { let ck = ''; return async (ruta, b, op = {}) => { const r = await fetch(base + ruta, { method: b === undefined ? 'GET' : 'POST', headers: { cookie: ck, ...(Buffer.isBuffer(b) ? { 'content-type': 'audio/wav' } : {}), ...op.h }, body: b === undefined ? undefined : Buffer.isBuffer(b) ? b : JSON.stringify(b) }); const c = r.headers.get('set-cookie'); if (c) ck = c.split(';')[0]; return { s: r.status, d: await r.json() }; }; };
  const alta = async (usuario, role = 'student') => { const { code } = await createInvitation(db, { role }, reloj.t); const c = cliente(); const r = await c('/api/unirse', { codigo: code, usuario, nombre: usuario, clave: 'clave-segura' }); assert.equal(r.s, 200, JSON.stringify(r.d)); await c('/api/empezar', { nivel: 'nuevo', meta: 'normal' }); return c; };
  return { db, reloj, cliente, alta, dice: (x) => { dice = x; } };
}

test('memoria: el acierto aleja, el fallo acerca y repetir el mismo día no salta etapas', () => {
  const a = repasar(null, true, '2027-01-04'); assert.deepEqual([a.etapa, a.vence], [1, '2027-01-05']);
  assert.equal(repasar(a, true, '2027-01-04').etapa, 1);
  const b = repasar(a, true, '2027-01-05'); assert.deepEqual([b.etapa, b.vence], [2, '2027-01-08']);
  assert.equal(repasar(b, false, '2027-01-08').vence, '2027-01-09');
});
test('cadena: siete días la graban y olvidarla la devuelve al inicio', () => {
  let e = eslabon('x'); let r;
  for (let d = 1; d <= 7; d++) { r = avanzarCadena(e, true, `2027-01-0${d}`); e = r.eslabon; }
  assert.equal(r.evento, 'grabada'); assert.equal(avanzarCadena(e, true, '2027-01-07').evento, 'ya');
  const o = avanzarCadena({ ...eslabon('x'), dia: 4, ultimo: '2027-01-01' }, false, '2027-01-02'); assert.deepEqual([o.evento, o.eslabon.dia], ['reinicio', 0]);
});
test('racha: cuenta días hechos, el día libre conserva sin sumar', () => {
  const d = (dia, estado = 'hecho') => ({ dia, estado });
  assert.equal(racha([d('2027-01-01'), d('2027-01-02', 'libre'), d('2027-01-03')], '2027-01-04').actual, 2);
  assert.equal(racha([d('2027-01-01'), d('2027-01-03')], '2027-01-05').actual, 0);
});
test('contenido: las 72 lecciones producen pasos válidos y resolubles', () => {
  for (const l of LECCIONES) for (const p of pasosLeccion(l)) {
    if (p.tipo === 'elegir') { assert.ok(p.opciones.includes(p.correcta), l.id); assert.equal(new Set(p.opciones).size, p.opciones.length, `${l.id} opciones repetidas`); assert.ok(p.opciones.length >= 2); }
    if (p.tipo === 'armar') assert.ok(p.piezas.length > 1 && p.respuesta, l.id);
    if (p.tipo === 'responder') assert.ok(p.cliente && p.ejemplo, l.id);
  }
  for (const t of TEMAS) for (const id of t.ids) assert.ok(tarjeta(id).en && tarjeta(id).es);
});
test('voz: palabra que falta se marca y no arrastra a las demás', () => {
  const r = calificarFrase('Do you have a reservation?', eco('Do you have reservation'));
  assert.deepEqual(r.palabras.map((w) => w.ok), [true, true, true, false, true]); assert.ok(r.bien);
  assert.equal(calificarFrase('Do you have a reservation?', eco('banana')).estrellas, 0);
  assert.ok(calificarRespuesta(['Here is your check.'], eco('Here is your check')).bien);
  assert.equal(calificarRespuesta(['Here is your check.'], eco('I like football very much')).bien, false);
});
test('recorrido completo: entrar, lección, cadena, mesa, racha y tienda', async (t) => {
  const m = await monta(t); const c = await m.alta('ana');
  assert.equal((await m.cliente()('/api/yo')).s, 401);
  let yo = (await c('/api/yo')).d; assert.equal(yo.listo, true); assert.equal(yo.plan.length, 4); assert.equal(yo.racha.actual, 0);
  assert.equal((await c('/api/leccion/u5l1')).s, 403);
  const l = (await c('/api/leccion/u1l1')).d; const res = l.pasos.filter((p) => p.tipo === 'decir').map((p) => ({ id: p.tarjeta.id, bien: true }));
  const fin = (await c('/api/leccion/u1l1', { resultados: res, aciertos: 10, total: 10 })).d; assert.equal(fin.premio.xp, 30); assert.equal(fin.racha, true);
  assert.ok((await c('/api/leccion/u1l1', { resultados: res, aciertos: 10, total: 10 })).d.premio.xp <= 10);
  assert.equal((await c('/api/leccion/u1l1', { resultados: res, aciertos: 10, total: 10 })).d.premio.xp, 0);
  m.dice(null); assert.equal((await c('/api/voz?tipo=tarjeta&id=v:welcome_in', wav())).d.silencio, true);
  m.dice(''); assert.equal((await c('/api/voz?tipo=tarjeta&id=v:welcome_in', wav())).d.estrellas, 5);
  assert.equal((await c('/api/voz?tipo=tarjeta&id=nada', wav())).s, 404); assert.equal((await c('/api/voz?tipo=tarjeta&id=v:welcome_in', Buffer.from('basura'))).s, 400);
  const cad = (await c('/api/cadena')).d; assert.equal(cad.frases.length, 5);
  assert.equal((await c('/api/cadena', { id: cad.frases[0].id, recordada: true })).d.evento, 'avanza'); assert.equal((await c('/api/cadena', { id: cad.frases[0].id, recordada: true })).d.evento, 'ya');
  let mesa = (await c('/api/mesa', { local: 'cafe' })).d; assert.equal((await c(`/api/mesa/${mesa.id}/cerrar`, {})).s, 409);
  for (let i = 0; i < mesa.turnos.length; i++) { m.dice(mesa.turnos[i].ejemplo); const v = await c(`/api/voz?tipo=mesa&id=${mesa.id}&turno=${i}`, wav()); assert.ok(v.d.estrellas >= 4, `${mesa.turnos[i].ejemplo} ${JSON.stringify(v.d)}`); await c(`/api/mesa/${mesa.id}/seguir`, { turno: i }); }
  const cierre = (await c(`/api/mesa/${mesa.id}/cerrar`, {})).d; assert.ok(cierre.premio.propina > 0); assert.equal((await c(`/api/mesa/${mesa.id}/cerrar`, {})).d.premio.xp, 0);
  yo = (await c('/api/yo')).d; assert.equal(yo.racha.actual, 1); assert.equal(yo.cifras.mesas, 1);
  assert.equal((await c('/api/tienda', { id: 'look:lentejuelas' })).s, 409); const antes = yo.propinas;
  const { oferta, personas } = (await c('/api/tienda')).d; assert.equal(personas.length, 8); assert.ok(oferta.precio > 0);
  if (antes >= 60) { assert.equal((await c('/api/tienda', { id: 'fondo:nubes' })).s, 200); yo = (await c('/api/yo')).d; assert.equal(yo.propinas, antes - 60); assert.equal(yo.persona.fondo, 'nubes'); }
  await c('/api/persona', { look: 'lentejuelas', quien: 'kevin' }); yo = (await c('/api/yo')).d; assert.deepEqual([yo.persona.look, yo.persona.quien], ['clasico', 'kevin']);
  await c('/api/persona', { quien: 'nadie' }); await c('/api/ajustes', { color: 'gala' }); await c('/api/ajustes', { color: 'x' }); yo = (await c('/api/yo')).d; assert.deepEqual([yo.persona.quien, yo.ajustes.color], ['camila', 'gala']);
  m.reloj.t += 2 * DIA; yo = (await c('/api/yo')).d; assert.equal(yo.racha.actual, 1, 'el día libre salva la racha'); assert.equal(yo.libres, 0);
  m.reloj.t += 3 * DIA; assert.equal((await c('/api/yo')).d.racha.actual, 0);
});
test('alumnos aislados, ranking opcional y administración protegida', async (t) => {
  const m = await monta(t); const jefe = await m.alta('jefe', 'admin'); const a = await m.alta('ana'); const b = await m.alta('beto');
  const mesa = (await a('/api/mesa', { local: 'cafe' })).d; assert.equal((await b(`/api/mesa/${mesa.id}/seguir`, { turno: 0 })).s, 404);
  assert.equal((await a('/api/admin')).s, 403); await a('/api/ajustes', { ranking: false, tema: 'oscuro', volumen: 9 });
  assert.equal((await a('/api/yo')).d.ajustes.volumen, 1); assert.equal((await b('/api/ranking')).d.filas.some((f) => f.nombre === 'ana'), false);
  const { enlace } = (await jefe('/api/admin/enlace', {})).d; const n = m.cliente();
  assert.equal((await n('/api/unirse', { codigo: enlace, usuario: 'ana', nombre: 'Otra', clave: 'clave-segura' })).s, 400);
  assert.equal((await n('/api/unirse', { codigo: enlace, usuario: 'carla', nombre: 'Carla', clave: 'clave-segura' })).s, 200);
  assert.equal((await a('/api/entrar', { usuario: 'ana', clave: 'mala' })).s, 401);
  assert.equal((await a('/api/ajustes', { tema: 'claro' }, { h: { origin: 'https://otro.example' } })).s, 403);
});
test('dos envíos a la vez no pagan doble', async (t) => {
  const m = await monta(t); const c = await m.alta('ana'); const e = { resultados: [], aciertos: 5, total: 5 };
  await Promise.all([1, 2, 3, 4].map(() => c('/api/leccion/u1l1', e))); assert.equal((await c('/api/yo')).d.xp, 40);
});
test('escucha: si uno falla descansa y pasa el siguiente; el silencio no se convierte en palabras', async () => {
  const { creaEscucha, esFantasma } = await import('../server/escucha.js'); const { ProviderError } = await import('../../server/voice/providers.js');
  let t = 0; let malas = 0;
  const e = creaEscucha({ config: {}, reloj: () => t, extra: [{ nombre: 'a', oir: async () => { malas++; throw new ProviderError('auth', 'x'); } }, { nombre: 'b', oir: async () => ({ status: 'ok', text: 'hi' }) }] });
  assert.equal((await e.assess({})).proveedor, 'b'); await e.assess({}); assert.equal(malas, 1); t = 7 * 3600e3; await e.assess({}); assert.equal(malas, 2);
  assert.ok(esFantasma('Thank you.', 'Here is your check', 2, 0.3)); assert.equal(esFantasma('Thank you.', 'Thank you so much', 2, 0.3), false);
});
test('voz: si el servidor no puede oír, el texto del teléfono también cuenta', async (t) => {
  const m = await monta(t); const c = await m.alta('ana'); const id = 'v:welcome_in';
  const r = await c(`/api/voz/texto?tipo=tarjeta&id=${id}`, { texto: tarjeta(id).en }); assert.ok(r.d.bien); assert.equal(r.d.soloTexto, true);
  assert.equal((await c(`/api/voz/texto?tipo=tarjeta&id=${id}`, { texto: '' })).d.silencio, true);
});

test('calificar: números, precios, horas y grafías distintas cuentan como bien dichos', () => {
  const oye = (texto) => ({ status: 'ok', text: texto, soloTexto: true, score: 92, accuracy: 92, fluency: 92, prosody: 92, words: texto.split(/\s+/).map((word) => ({ word, accuracy: 92, error: 'None' })) });
  for (const [meta, oido] of [['I have forty dollars. The check is fifty.', 'I have $40, the check is 50.'], ['That is nine dollars and fifty cents.', 'That is $9.50.'], ['Your reservation is at seven thirty.', 'Your reservation is at 7:30.'], ['Right now there is about a 15-minute wait.', 'Right now there is about a fifteen minute wait.'], ['The chicken is twenty-eight dollars.', 'The chicken is $28.'], ['We did two hundred covers tonight.', 'We did 200 covers tonight.'], ['Table twelve needs more water.', 'Table 12 needs more water.'], ['The filet mignon is the most tender cut.', 'The fillet mignon is the most tender cut.'], ['Is this gluten-free?', 'Is this gluten free?'], ['The mahi-mahi tacos are very popular.', 'The mahi mahi tacos are very popular.']]) { const r = calificarFrase(meta, oye(oido)); assert.ok(r.bien && r.palabras.every((w) => w.ok), `${meta} ← ${oido}: ${JSON.stringify(r.palabras)}`); }
  for (const [meta, oido] of [['Fifteen or fifty?', 'Fifty or fifty?'], ['Can I get you a refill?', 'Can I banana?'], ['The bottle is fifty dollars.', 'The bottle is $15.']]) assert.ok(calificarFrase(meta, oye(oido)).palabras.some((w) => !w.ok), `${meta} ← ${oido}`);
});
test('catálogo: toda frase dicha tal cual saca la nota completa', () => {
  for (const t of TARJETAS.values()) { const r = calificarFrase(t.en, eco(t.en)); assert.ok(r.bien && r.palabras.every((w) => w.ok), t.en); }
});
test('voces: iPhone pide el audio por rangos y recibe justo ese trozo', async (t) => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs'); const { join } = await import('node:path'); const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(join(tmpdir(), 'e47-')); mkdirSync(join(dir, 'voz')); writeFileSync(join(dir, 'voz', 'a.mp3'), '0123456789'); const db = openDb(':memory:'); await prepararBase(db);
  const s = creaApp({ db, config: { ...loadConfig({}), produccion: true }, servicios: {}, voces: { disponible: false }, estaticos: '.', medios: dir }); await new Promise((r) => s.listen(0, r)); t.after(() => { s.closeAllConnections(); s.close(); rmSync(dir, { recursive: true, force: true }); });
  const pide = async (range) => { const r = await fetch(`http://127.0.0.1:${s.address().port}/voz/a.mp3`, { headers: range ? { range } : {} }); return [r.status, r.headers.get('content-range'), await r.text()]; };
  assert.deepEqual(await pide(), [200, null, '0123456789']); assert.deepEqual(await pide('bytes=0-1'), [206, 'bytes 0-1/10', '01']); assert.deepEqual(await pide('bytes=4-'), [206, 'bytes 4-9/10', '456789']); assert.deepEqual(await pide('bytes=-3'), [206, 'bytes 7-9/10', '789']); assert.equal((await pide('bytes=50-'))[0], 416);
});

test('tienda: la oferta cambia cada semana, rebaja de verdad y un perfil antiguo siempre se dibuja', () => {
  const vistas = new Set(); for (let i = 0; i < 12; i++) { const o = ofertaDe(new Date(Date.UTC(2027, 0, 4 + i * 7)).toISOString().slice(0, 10)); const a = ARTICULO.get(o.id); assert.ok(o.precio < a.precio && o.precio > a.precio / 2 && o.precio % 10 === 0); vistas.add(o.id); }
  assert.ok(vistas.size > 6); assert.deepEqual(personaDe({ piel: 2, pelo: 'corto', ropa: 'camisa' }), PERSONA_INICIAL);
});
test('dibujos: la palabra correcta, sin confundir significados', () => {
  assert.equal(dibujo({ palabra: 'crispy bacon', en: 'x' }), 'bacon'); assert.equal(dibujo({ palabra: null, en: 'We have key lime pie.' }), 'key-lime-pie'); assert.equal(dibujo({ palabra: 'rosé', en: 'x' }), 'rose'); assert.equal(dibujo({ palabra: null, en: 'Prices rose this year.' }), null); assert.equal(dibujo({ palabra: null, en: 'Good evening.' }), null);
});
