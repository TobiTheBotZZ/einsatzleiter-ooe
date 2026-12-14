// Zählerbasierter, deterministischer Zufall: jede Zufallszahl ist eine reine Funktion ihrer Schlüssel
// (Seed, Gebiet, Stichwort, Stunde, …). Dadurch ist die Einsatzfolge unabhängig von Simulationsreihenfolge,
// Schrittweite und Spielerentscheidungen – Nachsimulation und „bis zum nächsten Einsatz“ sind schnelle Scans,
// und ein späterer Push-Dienst könnte Alarmzeiten allein aus Seed und Zeit berechnen.

/** 32-bit-Mischfunktion (lowbias32, Chris Wellons). */
function mix32(x: number): number {
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
}

/** Hash beliebig vieler ganzzahliger Schlüssel → uint32. */
export function hash(...keys: number[]): number {
  let h = 0x9e3779b9;
  for (const k of keys) {
    h = mix32(h ^ mix32((k | 0) + 0x632be5ab));
    // obere Bits großer Zahlen (z. B. Stundenindex > 2^32 nie, aber Sicherheit für Zeitstempel)
    const hi = Math.floor(k / 4294967296);
    if (hi !== 0) h = mix32(h ^ (hi | 0));
  }
  return h;
}

/** Gleichverteilt in [0, 1) aus Schlüsseln. */
export function uniform(...keys: number[]): number {
  return hash(...keys) / 4294967296;
}

/** Stabiler numerischer Schlüssel für Zeichenketten (FNV-1a). */
export function strKey(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Poisson-Zufallszahl mit Mittelwert lambda, deterministisch aus Schlüsseln.
 * Schneller Pfad für kleine λ (typisch < 0.01 je Gebiet und Stunde): u ≥ e^-λ … Inversion.
 */
export function poisson(lambda: number, ...keys: number[]): number {
  if (lambda <= 0) return 0;
  if (lambda > 30) {
    // Normalnäherung für sehr große λ (nur aggregiert relevant)
    const u1 = Math.max(1e-12, uniform(...keys, 1));
    const u2 = uniform(...keys, 2);
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * z));
  }
  const u = uniform(...keys);
  let p = Math.exp(-lambda);
  let f = p;
  let k = 0;
  while (u > f && k < 200) {
    k++;
    p *= lambda / k;
    f += p;
  }
  return k;
}

/** Gewichtete Auswahl (Index) mit einer Gleichverteilten u. */
export function waehleGewichtet(gewichte: ArrayLike<number>, u: number): number {
  let s = 0;
  for (let i = 0; i < gewichte.length; i++) s += gewichte[i]!;
  let x = u * s;
  for (let i = 0; i < gewichte.length; i++) {
    x -= gewichte[i]!;
    if (x < 0) return i;
  }
  return gewichte.length - 1;
}
