// Abre la app en este computador con una base propia (data/nueva-local.db). No toca la base en línea.
//   npm run local            http://localhost:4747  (se reinicia solo si cambia el código)
process.env.E47_LOCAL = '1'; process.env.PORT ??= '4747';
await import('../app/server/index.js');
