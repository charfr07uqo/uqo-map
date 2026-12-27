/** Choix du pavillon, regroupé par campus. */
import { BUILDINGS, SITES } from '../../shared/sites.ts'
import { hasPlan } from '../data/load.ts'
import { useApp } from '../state/AppContext.tsx'

export function BuildingSelect() {
  const { state, openBuilding, t } = useApp()
  return (
    <select className="building-select" aria-label={t.pavilion} value={state.building} onChange={(event) => openBuilding(event.target.value)}>
      {[...SITES.values()].map((site) => (
        <optgroup key={site.id} label={site.name[state.lang]}>
          {[...BUILDINGS.values()]
            .filter((building) => building.site === site.id)
            .map((building) => (
              <option key={building.id} value={building.id}>
                {building.short}
                {!hasPlan(building.id) && ` (${t.planSoon})`}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  )
}
