// Corre en el hilo de audio: junta bloques de 2048 muestras y los manda. Así una pantalla ocupada no corta la voz.
class Captura extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(2048); this.n = 0; this.viva = true; this.port.onmessage = () => { if (this.n) this.port.postMessage(this.b.slice(0, this.n)); this.port.postMessage('fin'); this.viva = false; }; }
  process(entradas) { const c = entradas[0]?.[0]; if (c) for (let i = 0; i < c.length; i++) { this.b[this.n++] = c[i]; if (this.n === 2048) { this.port.postMessage(this.b.slice()); this.n = 0; } } return this.viva; }
}
registerProcessor('captura', Captura);
