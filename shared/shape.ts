/** Contrôles de forme communs à l'éditeur de plan et au serveur. */
import type { Ring } from './types.ts'

const cross = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)

/**
 * Vrai si un contour ne se recoupe pas lui-même.
 *
 * @param ring Anneau aplati, d'au moins trois sommets.
 * @returns false pour un contour en « 8 » ou réduit à une ligne.
 * @example isSimpleRing([0, 0, 2, 2, 2, 0, 0, 2]) // false
 */
export function isSimpleRing(ring: Ring): boolean {
  const n = ring.length / 2
  if (n < 3) return false
  for (let i = 0; i < n; i++) {
    const [a, b] = [i * 2, ((i + 1) % n) * 2]
    for (let j = i + 1; j < n; j++) {
      const [c, d] = [j * 2, ((j + 1) % n) * 2]
      if (a === d || b === c) {
        // arêtes voisines : refuser un aller-retour sur la même ligne
        const [p, q, r] = b === c ? [a, b, d] : [c, d, b]
        const flat = Math.abs(cross(ring[p], ring[p + 1], ring[q], ring[q + 1], ring[r], ring[r + 1])) < 1e-9
        if (flat && (ring[p] - ring[q]) * (ring[r] - ring[q]) + (ring[p + 1] - ring[q + 1]) * (ring[r + 1] - ring[q + 1]) > 0) return false
        continue
      }
      const s1 = cross(ring[a], ring[a + 1], ring[b], ring[b + 1], ring[c], ring[c + 1])
      const s2 = cross(ring[a], ring[a + 1], ring[b], ring[b + 1], ring[d], ring[d + 1])
      const s3 = cross(ring[c], ring[c + 1], ring[d], ring[d + 1], ring[a], ring[a + 1])
      const s4 = cross(ring[c], ring[c + 1], ring[d], ring[d + 1], ring[b], ring[b + 1])
      if (s1 * s2 < 0 && s3 * s4 < 0) return false
    }
  }
  return true
}
