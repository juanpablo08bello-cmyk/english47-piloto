// Memoria: dos mecanismos sencillos y complementarios.
//  · REPASO (tarjetas): cada acierto aleja el siguiente repaso; un fallo lo trae a mañana sin borrar todo lo avanzado.
//  · CADENA (frases diarias): dices la MISMA frase de memoria cada día. Si la olvidas, vuelve al día 1. A los 7 días queda grabada.
import { addDays } from './fechas.js';

export const INTERVALOS = [0, 1, 3, 7, 14, 30, 60, 120];
export const DOMINADA = 5;          // 30 días o más
export const DIAS_CADENA = 7;
export const FRASES_CADENA = 5;

/** Repasar dos veces el mismo día no salta etapas: la memoria necesita que pase el tiempo. */
export function repasar(prev, bien, hoy) {
  const c = prev ?? { etapa: 0, vence: hoy, aciertos: 0, fallos: 0, ultimo: null };
  if (!bien) return { etapa: Math.max(0, c.etapa - 2), vence: addDays(hoy, 1), aciertos: c.aciertos, fallos: c.fallos + 1, ultimo: hoy };
  const adelantado = c.ultimo === hoy || c.vence > hoy;
  if (adelantado && prev) return { ...c, aciertos: c.aciertos + 1, ultimo: hoy };
  const etapa = Math.min(c.etapa + 1, INTERVALOS.length - 1);
  return { etapa, vence: addDays(hoy, INTERVALOS[etapa]), aciertos: c.aciertos + 1, fallos: c.fallos, ultimo: hoy };
}

export const eslabon = (id) => ({ id, dia: 0, ultimo: null, reinicios: 0 });

/** Un día de la cadena. Solo cuenta una vez por fecha; olvidarla la devuelve al inicio. */
export function avanzarCadena(e, recordada, hoy) {
  if (e.ultimo === hoy) return { eslabon: e, evento: 'ya' };
  if (!recordada) return { eslabon: { ...e, dia: 0, ultimo: hoy, reinicios: e.reinicios + (e.dia > 0 ? 1 : 0) }, evento: e.dia > 0 ? 'reinicio' : 'aprendiendo' };
  const dia = e.dia + 1;
  return { eslabon: { ...e, dia, ultimo: hoy }, evento: dia >= DIAS_CADENA ? 'grabada' : 'avanza' };
}

/** Racha: días seguidos con práctica. Los días cubiertos por un «día libre» mantienen la racha, pero no la aumentan. */
export function racha(dias, hoy) {
  const m = new Map(dias.map((d) => [d.dia, d.estado]));
  let cursor = m.has(hoy) ? hoy : addDays(hoy, -1);
  let actual = 0;
  while (m.has(cursor)) { if (m.get(cursor) === 'hecho') actual += 1; cursor = addDays(cursor, -1); }
  let mejor = 0; let corre = 0; let antes = null;
  for (const [dia, estado] of [...m].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (antes && addDays(antes, 1) !== dia) corre = 0;
    if (estado === 'hecho') corre += 1;
    mejor = Math.max(mejor, corre); antes = dia;
  }
  return { actual, mejor, hoy: m.get(hoy) === 'hecho' };
}
