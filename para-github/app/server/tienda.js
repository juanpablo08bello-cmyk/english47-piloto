// Tienda: las propinas visten a tu personaje. Nada de lo que se compra afecta al aprendizaje.
const P = (tipo, lista) => lista.map(([id, nombre, precio, nivel]) => ({ id: `${tipo}:${id}`, tipo, valor: id, nombre, precio, nivel }));
export const ARTICULOS = [
  ...P('look', [['clasico', 'Camisa y corbata', 0, 'Básico'], ['barista', 'Barista', 0, 'Básico'], ['polo', 'Polo del local', 0, 'Básico'], ['chaleco', 'Chaleco con pajarita', 60, 'Clásico'], ['guayabera', 'Guayabera', 120, 'Clásico'], ['marinero', 'Marinero', 140, 'Clásico'], ['chef', 'Chef', 180, 'Especial'], ['tropical', 'Tropical', 220, 'Especial'], ['terciopelo', 'Terciopelo', 280, 'Especial'], ['neon', 'Neón 80s', 340, 'Leyenda'], ['esmoquin', 'Esmoquin de gala', 420, 'Leyenda'], ['lentejuelas', 'Lentejuelas de oro', 600, 'Leyenda']]),
  ...P('fondo', [['playa', 'Playa', 0, 'Básico'], ['cafe', 'Cafetería', 0, 'Básico'], ['nubes', 'Entre nubes', 60, 'Clásico'], ['jardin', 'Selva', 60, 'Clásico'], ['ocean', 'Ocean Drive', 90, 'Clásico'], ['cocina', 'Cocina', 90, 'Clásico'], ['comedor', 'Comedor', 120, 'Especial'], ['azotea', 'Azotea', 140, 'Especial'], ['neon', 'Noche de neón', 160, 'Especial'], ['lobby', 'Gran hotel', 200, 'Especial'], ['teatro', 'Teatro', 240, 'Leyenda'], ['oro', 'Lluvia de oro', 400, 'Leyenda']]),
  { id: 'libre', tipo: 'util', valor: 'libre', nombre: 'Día libre', precio: 50, desc: 'Protege tu racha un día que no puedas practicar.' },
];
export const ARTICULO = new Map(ARTICULOS.map((a) => [a.id, a]));
/** Quién eres es identidad, no premio: los ocho personajes son siempre gratis. */
export const PERSONAS = [['camila', 'Camila'], ['mateo', 'Mateo'], ['yesenia', 'Yesenia'], ['andre', 'Andre'], ['valentina', 'Valentina'], ['kevin', 'Kevin'], ['rosa', 'Rosa'], ['luis', 'Don Luis']].map(([id, nombre]) => ({ id, nombre }));
export const PERSONA_INICIAL = { quien: 'camila', look: 'clasico', fondo: 'playa' };
const QUIEN = new Set(PERSONAS.map((x) => x.id));
/** Deja solo lo que existe: un perfil antiguo o dañado siempre se puede dibujar. */
export const personaDe = (p) => ({ quien: QUIEN.has(p?.quien) ? p.quien : PERSONA_INICIAL.quien, look: ARTICULO.has(`look:${p?.look}`) ? p.look : PERSONA_INICIAL.look, fondo: ARTICULO.has(`fondo:${p?.fondo}`) ? p.fondo : PERSONA_INICIAL.fondo });
/** Una rebaja real por semana, la misma para todos: cambia cada lunes. */
export function ofertaDe(semana) {
  const l = ARTICULOS.filter((a) => a.precio >= 90 && a.tipo !== 'util');
  const n = Math.floor(Date.parse(`${semana}T00:00:00Z`) / 604800000);
  const a = l[(n * 7) % l.length];
  return { id: a.id, precio: Math.round(a.precio * 0.07) * 10 };
}
