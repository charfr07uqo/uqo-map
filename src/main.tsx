/** Point d'entrée de l'interface. */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Building } from '../shared/types.ts'
import { App } from './App.tsx'
import building from './data/building.json'
import './styles/app.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App building={building as unknown as Building} />
  </StrictMode>,
)
