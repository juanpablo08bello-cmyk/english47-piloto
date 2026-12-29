import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, loadDotEnv } from '../../server/config.js';
import { openStorage } from '../../server/storage/index.js';
import { createInvitation } from '../../server/auth.js';
import { createVoiceServices } from '../../server/voice/index.js';
import { prepararBase } from './base.js';
import { creaVoces } from './audio.js';
import { creaEscucha } from './escucha.js';
import { creaApp } from './web.js';

loadDotEnv();
// Modo local: base propia en data/, aunque el .env apunte a la base en línea.
if (process.env.E47_LOCAL === '1') for (const k of ['DATABASE_URL', 'STORAGE_DRIVER', 'RENDER', 'COOKIE_SECURE']) delete process.env[k];
const config = loadConfig(); 
if (process.env.E47_LOCAL === '1') { config.storage = 'sqlite'; config.dbPath = process.env.E47_DB || 'data/nueva-local.db'; config.cookieSecure = false; }
config.produccion = config.storage === 'postgres';
const db = await openStorage(config); await prepararBase(db);
const base = createVoiceServices(config);
const servicios = { judge: base.judge, tts: base.tts, pronunciation: creaEscucha({ azure: base.pronunciation, config }) };
const voces = creaVoces({ tts: servicios.tts, carpeta: process.env.E47_VOCES || 'data/voces' });
const app = creaApp({ db, config, servicios, voces, estaticos: fileURLToPath(new URL('../web/dist', import.meta.url)), medios: fileURLToPath(new URL('../medios', import.meta.url)) });

if (!(await db.prepare(`SELECT 1 AS x FROM users WHERE role='admin' AND active=1`).get())) {
  const fijo = process.env.ADMIN_INVITE_CODE;
  if (!config.produccion || /^[A-Za-z0-9_-]{32,128}$/.test(fijo ?? '')) {
    if (config.produccion ? !(await db.prepare(`SELECT 1 AS x FROM invitations WHERE role='admin'`).get()) : true) {
      const { code } = await createInvitation(db, { role: 'admin', label: 'administrador', bootstrapCode: config.produccion ? fijo : undefined }, Date.now());
      if (!config.produccion) writeFileSync(join(dirname(config.dbPath), 'primer-administrador.txt'), `http://localhost:${config.port}/#/unirse/${code}\n`);
    }
  } else console.error('Falta un administrador: configura ADMIN_INVITE_CODE.');
}
app.listen(config.port, config.host, () => console.log(`ENGLISH47 3.0 en http://localhost:${config.port} · voz: ${servicios.pronunciation?.name ?? 'no conectada'}`));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { app.close(() => process.exit(0)); setTimeout(() => process.exit(0), 4000).unref(); });
process.on('unhandledRejection', (e) => console.error('[promesa]', e));
