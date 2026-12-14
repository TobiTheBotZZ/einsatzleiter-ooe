// Sonnenhöhe (NOAA-Näherung, Genauigkeit ~0,5°) – für Dämmerung, Blendung, Dark-Mode.
const RAD = Math.PI / 180;

export function sonnenhoehe(tUtc: number, lat: number, lon: number): number {
  const jd = tUtc / 86_400_000 + 2440587.5;
  const n = jd - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * RAD;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const eps = (23.439 - 0.0000004 * n) * RAD;
  const dek = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const gmst = (18.697374558 + 24.06570982441908 * n) % 24;
  const ha = ((gmst * 15 + lon) * RAD - ra) % (2 * Math.PI);
  const h = Math.asin(Math.sin(lat * RAD) * Math.sin(dek) + Math.cos(lat * RAD) * Math.cos(dek) * Math.cos(ha));
  return h / RAD;
}

export type Licht = 'tag' | 'daemmerung' | 'nacht';

/** Bürgerliche Dämmerung: Sonne zwischen −6° und +3° (inkl. tiefstehender Sonne). */
export function licht(hoehe: number): Licht {
  if (hoehe > 3) return 'tag';
  if (hoehe > -6) return 'daemmerung';
  return 'nacht';
}
