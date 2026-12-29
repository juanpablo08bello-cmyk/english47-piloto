import { buildMesa, SCENE_IDS } from '../../content/mesas.js';
import { RESTAURANTES } from '../../content/restaurantes.js';
import { TARJETAS, LECCIONES } from '../server/catalogo.js';
const cli = new Map(); const mod = new Set(); let antes = 0;
for (let i = 0; i < 60000; i++) { const m = buildMesa(Math.random, { level: 1 + (i % 4), scene: i % 2 ? SCENE_IDS[i % SCENE_IDS.length] : null, restaurant: RESTAURANTES[i % 5] }); const g = m.persona.gender; for (const s of m.steps) { cli.set(g + s.guest.en, 1); mod.add(s.say.en); } cli.set(g + m.closing.en, 1); if (i % 15000 === 14999) { console.log(i + 1, cli.size, mod.size, 'nuevas', cli.size - antes); antes = cli.size; } }
console.log('caracteres', [...cli.keys()].join('').length + [...mod].join('').length, 'tarjetas', [...TARJETAS.values()].reduce((a, t) => a + t.en.length, 0));
