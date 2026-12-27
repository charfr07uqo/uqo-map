/**
 * Détecte l'inactivité devant une borne : avertit pendant un compte à rebours,
 * puis remet l'écran à zéro pour la personne suivante.
 */
import { useEffect, useRef, useState } from 'react'

/**
 * @param enabled Faux sur l'écran d'accueil, où il n'y a rien à remettre à zéro.
 * @param idleSeconds Délai avant l'avertissement.
 * @param warningSeconds Durée de l'avertissement.
 * @param onReset Remise à zéro.
 * @returns Secondes restantes pendant l'avertissement, sinon null.
 */
export function useIdle(enabled: boolean, idleSeconds: number, warningSeconds: number, onReset: () => void): number | null {
  const [left, setLeft] = useState<number | null>(null)
  const callback = useRef(onReset)
  useEffect(() => {
    callback.current = onReset
  })

  useEffect(() => {
    if (!enabled) return
    let last = Date.now()
    const touch = () => {
      last = Date.now()
      setLeft(null)
    }
    const timer = setInterval(() => {
      const remaining = Math.ceil(idleSeconds + warningSeconds - (Date.now() - last) / 1000)
      if (remaining <= 0) {
        touch()
        callback.current()
      } else setLeft(remaining <= warningSeconds ? remaining : null)
    }, 500)
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const
    events.forEach((name) => addEventListener(name, touch, { passive: true }))
    return () => {
      clearInterval(timer)
      events.forEach((name) => removeEventListener(name, touch))
      setLeft(null)
    }
  }, [enabled, idleSeconds, warningSeconds])
  return left
}
