/** Pictogramme vectoriel, décoratif par défaut. */
import { ICONS, type IconName, type IconShape } from './iconPaths.ts'

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const shape: IconShape = ICONS[name]
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      {shape.fill && <path d={shape.fill} fill="currentColor" />}
      {shape.stroke && <path d={shape.stroke} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  )
}
