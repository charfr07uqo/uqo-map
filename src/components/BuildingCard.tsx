/** Fiche d'un pavillon dont le plan intérieur n'est pas encore disponible. */
import { SITES } from '../../shared/sites.ts'
import { useApp } from '../state/AppContext.tsx'

export function BuildingCard() {
  const { state, campus, t } = useApp()
  const { name, address, site } = campus.pavilion
  const place = t.campusOf(SITES.get(site)!.name[state.lang])
  return (
    <article className="card building-card">
      <h2>{name[state.lang]}</h2>
      {place.toLowerCase() !== name[state.lang].toLowerCase() && <p className="card__name">{place}</p>}
      <p className="building-card__address">{address}</p>
      <p className="hint">{t.noPlan}</p>
    </article>
  )
}
