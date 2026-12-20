import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, call } from '../api'
import { StatusBadge } from '../components/StatusBadge'
import { useRun } from '../components/Toast'
import { recipeSummary } from '../costing'
import { eur, num } from '../format'
import { useRecipes, useSettings } from '../hooks'

type SortKey = 'name' | 'cost' | 'price' | 'margin' | 'fc'

export function Ricette() {
  const { data: recipes, reload } = useRecipes()
  const { data: settings } = useSettings()
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'name', dir: 1 })
  const nav = useNavigate()
  const run = useRun()

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = recipes
      .filter((r) => !q || `${r.name} ${r.category}`.toLowerCase().includes(q))
      .map((r) => ({ r, s: recipeSummary(r, settings.target_food_cost) }))
    const val = (x: (typeof list)[number]) =>
      sort.key === 'name' ? x.r.name.toLowerCase()
      : sort.key === 'cost' ? x.s.costPerPortion
      : sort.key === 'price' ? x.r.selling_price
      : sort.key === 'margin' ? x.s.margin
      : (x.s.foodCostPct ?? Infinity)
    return list.sort((a, b) => (val(a) < val(b) ? -1 : val(a) > val(b) ? 1 : 0) * sort.dir)
  }, [recipes, settings, query, sort])

  const th = (key: SortKey, label: string, right = true) => (
    <th
      className={`${right ? 'r' : ''} sortable`}
      onClick={() => setSort((s) => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : 1 }))}
    >
      {label} {sort.key === key ? (sort.dir === 1 ? '↑' : '↓') : ''}
    </th>
  )

  return (
    <div className="page">
      <header className="page-head">
        <h1>Ricette</h1>
        <div className="actions">
          <input type="search" placeholder="Cerca ricetta…" value={query} onChange={(e) => setQuery(e.target.value)} />
          <button className="primary" onClick={() => nav('/ricette/nuova')}>
            + Nuova ricetta
          </button>
        </div>
      </header>

      {recipes.length === 0 ? (
        <div className="empty">
          <p>Nessuna ricetta salvata.</p>
          <p className="muted">Crea una ricetta scegliendo gli ingredienti e le quantità: il costo si calcola da solo.</p>
        </div>
      ) : (
        <table className="table">
          <thead>
            <tr>
              {th('name', 'Ricetta', false)}
              <th>Categoria</th>
              <th className="r">Porzioni</th>
              {th('cost', 'Costo porzione')}
              {th('price', 'Prezzo (IVA incl.)')}
              {th('margin', 'Margine')}
              {th('fc', 'Food cost')}
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map(({ r, s }) => (
              <tr key={r.id} className="clickable" onClick={() => nav(`/ricette/${r.id}`)}>
                <td className="strong">{r.name}</td>
                <td>{r.category || <span className="muted">–</span>}</td>
                <td className="r">{num(r.portions)}</td>
                <td className="r">{eur(s.costPerPortion)}</td>
                <td className="r">{eur(r.selling_price)}</td>
                <td className={`r ${s.margin < 0 ? 'neg' : ''}`}>{eur(s.margin)}</td>
                <td className="r">
                  <StatusBadge foodCostPct={s.foodCostPct} target={settings.target_food_cost} />
                </td>
                <td className="r nowrap">
                  <button
                    className="link"
                    onClick={async (e) => {
                      e.stopPropagation()
                      const copy = await run(() => call(api().recipes.duplicate(r.id)), 'Ricetta duplicata')
                      if (copy) nav(`/ricette/${copy.id}`)
                    }}
                  >
                    Duplica
                  </button>
                  <button
                    className="link danger"
                    onClick={async (e) => {
                      e.stopPropagation()
                      if (!confirm(`Eliminare la ricetta "${r.name}"?`)) return
                      const ok = await run(() => call(api().recipes.delete(r.id)), 'Ricetta eliminata')
                      if (ok !== undefined) reload()
                    }}
                  >
                    Elimina
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
