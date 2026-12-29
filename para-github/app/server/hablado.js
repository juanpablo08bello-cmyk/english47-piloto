// El reconocedor escribe «$40», «7:30» o «15-minute»; el alumno dijo palabras. Aquí todo vuelve a palabras antes de comparar.
const U = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const D = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
export function numero(n) {
  if (n < 20) return U[n]; if (n < 100) return D[Math.floor(n / 10)] + (n % 10 ? ` ${U[n % 10]}` : '');
  if (n < 1000) return `${U[Math.floor(n / 100)]} hundred${n % 100 ? ` ${numero(n % 100)}` : ''}`;
  if (n < 1e6) return `${numero(Math.floor(n / 1000))} thousand${n % 1000 ? ` ${numero(n % 1000)}` : ''}`; return String(n);
}
const ORD = { 1: 'first', 2: 'second', 3: 'third', 4: 'fourth', 5: 'fifth', 6: 'sixth', 7: 'seventh', 8: 'eighth', 9: 'ninth', 10: 'tenth', 20: 'twentieth', 21: 'twenty first', 30: 'thirtieth' };
// Se oyen igual (o casi) y el reconocedor elige una escritura: no es fallo del alumno.
const IGUAL = { fillet: 'filet', omelette: 'omelet', whisky: 'whiskey', cheque: 'check', stake: 'steak', cesar: 'caesar', two: 'to', too: 'to', four: 'for', eight: 'ate', one: 'won', their: 'there', "they're": 'there', know: 'no', sea: 'see', buy: 'by', bye: 'by', meat: 'meet', maam: 'mam', "ma'am": 'mam', wright: 'right', write: 'right', desert: 'dessert', grey: 'gray', yogurt: 'yoghurt', donuts: 'doughnuts', donut: 'doughnut', chilli: 'chili', okay: 'ok', o: 'zero', wait: 'weight', plane: 'plain', hole: 'whole', our: 'hour', im: "i'm", till: 'until' };

export function hablado(texto) {
  return String(texto ?? '').replace(/[’‘]/g, "'").replace(/(\d),(?=\d{3})/g, '$1')
    .replace(/\$\s?(\d+)(?:\.(\d{2}))?/g, (_, a, c) => `${numero(+a)} dollar${+a === 1 ? '' : 's'}${c && +c ? ` and ${numero(+c)} cents` : ''}`)
    .replace(/\b(\d{1,2}):(\d{2})\b/g, (_, h, m) => `${numero(+h)}${+m ? ` ${+m < 10 ? 'oh ' : ''}${numero(+m)}` : ''}`)
    .replace(/\b(\d{1,2})(?:st|nd|rd|th)\b/gi, (x, n) => ORD[n] ?? x)
    .replace(/(\d+)\s?%/g, (_, n) => `${numero(+n)} percent`).replace(/\b(\d+)\/2\b/g, 'half')
    .replace(/\d+/g, (n) => ` ${n.length < 7 ? numero(+n) : n} `).replace(/&/g, ' and ').replace(/([a-z])[-–—/]([a-z])/gi, '$1 $2').replace(/([a-z])[-–—/]([a-z])/gi, '$1 $2').replace(/\s+/g, ' ').trim();
}
export const mismoSonido = (w) => IGUAL[w] ?? w;
/** Parecido de escritura para nombres de platos poco comunes: «mahi», «broccolini»… */
export function casi(a, b) {
  if (a === b) return true; const l = Math.max(a.length, b.length); const tope = l >= 9 ? 2 : l >= 6 ? 1 : 0; if (!tope || a[0] !== b[0] || Math.abs(a.length - b.length) > tope) return false;
  let f = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const g = [i]; for (let j = 1; j <= b.length; j++) g[j] = Math.min(f[j] + 1, g[j - 1] + 1, f[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); f = g; } return f[b.length] <= tope;
}
