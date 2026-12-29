// Tablas nuevas (prefijo e_). Solo se AGREGAN: las cuentas y sesiones existentes siguen valiendo.
export const TABLAS = [
  `CREATE TABLE IF NOT EXISTS e_perfil (user_id INTEGER PRIMARY KEY, datos TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS e_tarjetas (user_id INTEGER NOT NULL, id TEXT NOT NULL, etapa INTEGER NOT NULL, vence TEXT NOT NULL, aciertos INTEGER NOT NULL, fallos INTEGER NOT NULL, ultimo TEXT, PRIMARY KEY (user_id, id))`,
  `CREATE TABLE IF NOT EXISTS e_eventos (user_id INTEGER NOT NULL, clave TEXT NOT NULL, dia TEXT NOT NULL, xp INTEGER NOT NULL, propina INTEGER NOT NULL, PRIMARY KEY (user_id, clave))`,
  `CREATE INDEX IF NOT EXISTS e_eventos_dia ON e_eventos (dia, user_id)`,
  `CREATE TABLE IF NOT EXISTS e_dias (user_id INTEGER NOT NULL, dia TEXT NOT NULL, estado TEXT NOT NULL, PRIMARY KEY (user_id, dia))`,
  `CREATE TABLE IF NOT EXISTS e_mesas (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, dia TEXT NOT NULL, estado TEXT NOT NULL, datos TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS e_mesas_user ON e_mesas (user_id, dia)`,
  `CREATE TABLE IF NOT EXISTS e_global (clave TEXT PRIMARY KEY, valor TEXT NOT NULL)`,
];

/**
 * Cambios de la base, en orden. Para cambiar algo: AÑADE un paso al final, nunca edites uno ya publicado.
 * El servidor los aplica solo al arrancar, una vez cada uno, todos o ninguno.
 */
export const PASOS = [TABLAS];
export const PERMISO = 'GRANT CREATE ON SCHEMA english47 TO english47_app;';

export async function prepararBase(db, pasos = PASOS) {
  if (db.dialect !== 'postgres') {
    db.exec(TABLAS.at(-1)); const leer = () => Number(db.prepare(`SELECT valor FROM e_global WHERE clave='esquema'`).get()?.valor ?? 0);
    for (let n = leer(); n < pasos.length; n++) { db.exec('BEGIN'); try { for (const t of pasos[n]) db.exec(t); db.prepare(`INSERT INTO e_global (clave, valor) VALUES ('esquema', ?) ON CONFLICT (clave) DO UPDATE SET valor=excluded.valor`).run(String(n + 1)); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } }
    return;
  }
  const leer = async () => (await db.query(`SELECT to_regclass('english47.e_global') AS t`)).rows[0].t ? Number((await db.query(`SELECT valor FROM english47.e_global WHERE clave='esquema'`)).rows[0]?.valor ?? 0) : 0;
  if (await leer() >= pasos.length) return;
  try {
    await db.transaction(async () => {
      await db.lock(-48); // Dos servidores a la vez (el viejo y el nuevo durante un despliegue) no deben pisarse.
      for (let n = await leer(); n < pasos.length; n++) { for (const t of pasos[n]) await db.query(t); await db.query(`INSERT INTO e_global (clave, valor) VALUES ('esquema', $1) ON CONFLICT (clave) DO UPDATE SET valor=excluded.valor`, [String(n + 1)]); }
    });
  } catch (err) { throw new Error(err.code === '42501' ? `La base no deja crear tablas. Una sola vez, en el editor SQL de Supabase: ${PERMISO}` : `No se pudo preparar la base: ${err.message}`); }
}
