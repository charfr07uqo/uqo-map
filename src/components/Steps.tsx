/** Résumé et consignes d'un itinéraire ; toucher une consigne la montre sur la carte. */
import { useApp, type RouteInfo } from '../state/AppContext.tsx'
import type { Direction } from '../utils/directions.ts'
import { floorName, formatDistance, formatDuration, placeLine } from '../utils/format.ts'
import { Icon } from './Icon.tsx'
import type { IconName } from './iconPaths.ts'

const ICON: Record<Direction['kind'], IconName> = { start: 'start', left: 'left', right: 'right', elevator: 'elevator', stairs: 'stairs', arrive: 'flag' }

export function Steps({ route, onShow }: { route: RouteInfo; onShow?: () => void }) {
  const { state, dispatch, campus, t } = useApp()
  const { lang } = state

  const label = (step: Direction): string => {
    switch (step.kind) {
      case 'start':
        return route.from ? `${t.start}\u00a0: ${placeLine(route.from, lang)}` : t.start
      case 'arrive':
        return route.to ? `${t.arrive}\u00a0: ${placeLine(route.to, lang)}` : t.arrive
      case 'left':
        return t.turnLeft
      case 'right':
        return t.turnRight
      default: {
        const verb = step.kind === 'elevator' ? t.takeElevator : step.goingUp ? t.stairsUp : t.stairsDown
        return `${verb} ${t.upTo} ${floorName(campus, step.toFloor!, lang, true)}`
      }
    }
  }
  // l'espace insécable avant les deux-points n'existe pas en anglais
  const typography = (text: string) => (lang === 'en' ? text.replace('\u00a0:', ':') : text)

  return (
    <ol className="steps">
      {route.directions.map((step, i) => (
        <li key={i} className={`step step--${step.kind}`}>
          <button
            type="button"
            onClick={() => {
              const after = step.toFloor && route.route?.parts.find((part) => part.type !== 'walk' && part.start === step.p)
              dispatch({ type: 'show', floor: step.toFloor ?? step.floor, focus: { kind: 'point', p: after && after.type !== 'walk' ? after.end : step.p, radius: 14 } })
              onShow?.()
            }}
          >
            <span className="step__icon">
              <Icon name={ICON[step.kind]} />
            </span>
            <span className="step__text">
              <span className="step__label">{typography(label(step))}</span>
              {step.near && <span className="step__hint">{typography(`${t.landmark}\u00a0: ${placeLine(step.near, lang)}`)}</span>}
              {step.distance >= 2 && step.kind !== 'arrive' && <span className="step__hint">{t.then(formatDistance(step.distance))}</span>}
            </span>
          </button>
        </li>
      ))}
    </ol>
  )
}

export function RouteSummary({ route }: { route: RouteInfo }) {
  const { state, dispatch, campus, t } = useApp()
  const { lang } = state
  if (!route.ready) return null
  if (!route.route)
    return (
      <div className="empty" role="status">
        <p>{state.stepFree ? t.noStepFree : t.noRoute}</p>
        {state.stepFree && (
          <button type="button" className="button" onClick={() => dispatch({ type: 'stepFree', value: false })}>
            {t.showWithStairs}
          </button>
        )}
      </div>
    )
  const found = route.route
  const levels = found.parts.filter((part) => part.type !== 'walk')
  if (found.length < 1 && !levels.length) return <p className="empty">{t.sameplace}</p>
  return (
    <div className="summary" role="status">
      <p className="summary__time">
        <strong>{formatDuration(found.duration, lang)}</strong> <span>{formatDistance(found.length)}</span>
      </p>
      {levels.length > 0 && (
        <p className="summary__levels">
          {levels.map((part, i) => (
            <span key={i}>
              <Icon name={part.type} size={18} /> {floorName(campus, part.to, lang)}
            </span>
          ))}
        </p>
      )}
      {found.goesOutside && <p>{t.outside}</p>}
    </div>
  )
}
