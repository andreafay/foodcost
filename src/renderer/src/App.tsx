import { HashRouter, NavLink, Navigate, Route, Routes } from 'react-router-dom'
import { ToastProvider } from './components/Toast'
import { NAV } from './i18n/it'
import { Dashboard } from './pages/Dashboard'
import { Ricette } from './pages/Ricette'
import { RicettaEditor } from './pages/RicettaEditor'
import { Ingredienti } from './pages/Ingredienti'
import { ImportaFattura } from './pages/ImportaFattura'
import { Impostazioni } from './pages/Impostazioni'

const links: [string, string][] = [
  ['/dashboard', NAV.dashboard],
  ['/ricette', NAV.ricette],
  ['/ingredienti', NAV.ingredienti],
  ['/importa', NAV.importa],
  ['/impostazioni', NAV.impostazioni]
]

export function App() {
  return (
    <ToastProvider>
      <HashRouter>
        <div className="shell">
          <nav className="sidebar">
            <div className="brand">
              Food <span>Cost</span>
            </div>
            {links.map(([to, label]) => (
              <NavLink key={to} to={to} className={({ isActive }) => (isActive ? 'nav active' : 'nav')}>
                {label}
              </NavLink>
            ))}
          </nav>
          <main className="content">
            <Routes>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/ricette" element={<Ricette />} />
              <Route path="/ricette/:id" element={<RicettaEditor />} />
              <Route path="/ingredienti" element={<Ingredienti />} />
              <Route path="/importa" element={<ImportaFattura />} />
              <Route path="/impostazioni" element={<Impostazioni />} />
            </Routes>
          </main>
        </div>
      </HashRouter>
    </ToastProvider>
  )
}
