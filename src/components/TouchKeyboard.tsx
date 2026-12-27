/** Clavier à l'écran pour la borne : grandes touches, chiffres en premier. */
import { useApp } from '../state/AppContext.tsx'
import { Icon } from './Icon.tsx'

const ROWS = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM-']

export function TouchKeyboard({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useApp()
  const press = (key: string) => onChange((value + key).slice(0, 40))
  return (
    // le champ garde l'aspect actif : les touches ne prennent pas le focus
    <div className="keyboard" onPointerDown={(event) => event.preventDefault()}>
      {ROWS.map((row, i) => (
        <div key={row} className="keyboard__row">
          {[...row].map((key) => (
            <button key={key} type="button" onClick={() => press(key)}>
              {key}
            </button>
          ))}
          {i === 3 && (
            <button type="button" className="keyboard__wide" aria-label={t.clear} onClick={() => onChange(value.slice(0, -1))}>
              <Icon name="backspace" size={34} />
            </button>
          )}
        </div>
      ))}
      <div className="keyboard__row">
        <button type="button" className="keyboard__space" onClick={() => press(' ')}>
          {t.space}
        </button>
      </div>
    </div>
  )
}
