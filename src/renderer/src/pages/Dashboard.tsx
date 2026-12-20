import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'
import { costStatus, lineCost, summarize, type CostStatus } from '@shared/units'
import { recipeSummary } from '../costing'
import { eur, pct } from '../format'
import { useIngredients, useRecipes, useSettings } from '../hooks'
import { STATUS_LABEL } from '../i18n/it'

// Fixed status palette (validated reference instance), always paired with a label.
const STATUS_COLOR: Record<CostStatus, string> = {
  ok: '#0aac23',
  warn: '#fbb315',
  bad: '#dc3c3d',
  none: 'var(--line-strong)'
}
const STATUS_ICON: Record<CostStatus, string> = { ok: '✓', warn: '!', bad: '✕', none: '–' }
// Theme-aware colors come from CSS variables (see styles.css).
const SERIES = 'var(--series)'
const AXIS = { fontSize: 12, fill: 'var(--chart-axis)' }

function ChartTooltip({ active, payload, format }: any) {
  if (!active || !payload?.length) return null
  const d = payload[0].payload
  return (
    <div className="chart-tip">
      <strong>{d.name}</strong>
      <div>{format(d)}</div>
    </div>
  )
}

export function Dashboard() {
  const { data: recipes } = useRecipes()
  const { data: ingredients } = useIngredients()
  const { data: settings } = useSettings()
  const target = settings.target_food_cost
  const nav = useNavigate()

  const rows = useMemo(
    () =>
      recipes.map((r) => {
        const s = recipeSummary(r, target)
        return { id: r.id, name: r.name, s, status: costStatus(s.foodCostPct, target) }
      }),
    [recipes, target]
  )

  const priced = rows.filter((r) => r.s.foodCostPct != null)
  const avgFc = priced.length ? priced.reduce((a, r) => a + (r.s.foodCostPct ?? 0), 0) / priced.length : null
  const avgMargin = priced.length ? priced.reduce((a, r) => a + r.s.margin, 0) / priced.length : null
  const overTarget = rows.filter((r) => r.status === 'bad' || r.status === 'warn')

  // Recipes that a recent ingredient price change pushed above target.
  const pushedOver = useMemo(() => {
    const prev = new Map(ingredients.map((i) => [i.id, i.prev_price_per_base_unit ?? i.price_per_base_unit]))
    return recipes.flatMap((r) => {
      const now = recipeSummary(r, target)
      const before = summarize(
        r.items.map((it) => ({ ...it, price_per_base_unit: prev.get(it.ingredient_id) ?? it.price_per_base_unit })),
        r.portions,
        r.selling_price,
        r.vat_rate,
        target
      )
      if (now.foodCostPct == null || before.foodCostPct == null) return []
      return now.foodCostPct > target && before.foodCostPct <= target
        ? [{ id: r.id, name: r.name, before: before.foodCostPct, now: now.foodCostPct }]
        : []
    })
  }, [recipes, ingredients, target])

  // Ingredients by share of total cost across all recipes (per portion).
  const topIngredients = useMemo(() => {
    const totals = new Map<string, number>()
    let all = 0
    for (const r of recipes)
      for (const it of r.items) {
        const c = lineCost(it.quantity, it.unit, it.price_per_base_unit, it.waste_pct) / (r.portions || 1)
        totals.set(it.ingredient_name, (totals.get(it.ingredient_name) ?? 0) + c)
        all += c
      }
    return [...totals.entries()]
      .map(([name, cost]) => ({ name, cost, share: all > 0 ? (cost / all) * 100 : 0 }))
      .sort((a, b) => b.cost - a.cost)
      .slice(0, 8)
  }, [recipes])

  const marginData = [...priced].sort((a, b) => b.s.margin - a.s.margin).map((r) => ({ id: r.id, name: r.name, value: r.s.margin }))
  const fcData = [...priced]
    .sort((a, b) => (b.s.foodCostPct ?? 0) - (a.s.foodCostPct ?? 0))
    .map((r) => ({ id: r.id, name: r.name, value: r.s.foodCostPct ?? 0, status: r.status }))
  const fcStep = Math.max(...fcData.map((d) => d.value), target * 1.1) > 50 ? 20 : 10
  const fcMax = Math.ceil(Math.max(...fcData.map((d) => d.value), target * 1.1) / fcStep) * fcStep
  const chartHeight = (n: number) => Math.max(140, n * 34 + 40)

  if (recipes.length === 0)
    return (
      <div className="page">
        <header className="page-head">
          <h1>Dashboard</h1>
        </header>
        <div className="empty">
          <p>Ancora nessun dato da mostrare.</p>
          <p className="muted">
            1. Aggiungi gli <Link to="/ingredienti">ingredienti</Link> o <Link to="/importa">importa una fattura</Link>
            <br />
            2. Crea le tue <Link to="/ricette/nuova">ricette</Link> con il prezzo di vendita
          </p>
        </div>
      </div>
    )

  return (
    <div className="page">
      <header className="page-head">
        <h1>Dashboard</h1>
      </header>

      <div className="tiles">
        <div className="tile">
          <div className="label">Ricette</div>
          <div className="value">{recipes.length}</div>
        </div>
        <div className="tile">
          <div className="label">Food cost medio</div>
          <div className="value">{pct(avgFc)}</div>
          <div className="muted small">obiettivo {pct(target)}</div>
        </div>
        <div className="tile">
          <div className="label">Margine medio per porzione</div>
          <div className="value">{eur(avgMargin)}</div>
        </div>
        <div className="tile">
          <div className="label">Ricette sopra obiettivo</div>
          <div className={`value ${overTarget.length ? 'neg' : ''}`}>{overTarget.length}</div>
        </div>
      </div>

      {pushedOver.length > 0 && (
        <section className="card alert">
          <h3>⚠ Aumenti di prezzo hanno portato queste ricette sopra l'obiettivo</h3>
          <ul>
            {pushedOver.map((p) => (
              <li key={p.id}>
                <Link to={`/ricette/${p.id}`}>{p.name}</Link>: food cost da {pct(p.before)} a {pct(p.now)}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="charts">
        <section className="card">
          <h3>Food cost % per ricetta</h3>
          <div className="legend">
            {(['ok', 'warn', 'bad'] as CostStatus[]).map((s) => (
              <span key={s}>
                <i style={{ background: STATUS_COLOR[s] }}>{STATUS_ICON[s]}</i> {STATUS_LABEL[s]}
              </span>
            ))}
            <span>
              <b className="target-swatch" /> Obiettivo {pct(target)}
            </span>
          </div>
          <ResponsiveContainer width="100%" height={chartHeight(fcData.length)}>
            <BarChart data={fcData} layout="vertical" margin={{ left: 8, right: 48, top: 8, bottom: 8 }} barCategoryGap={6}>
              <CartesianGrid horizontal={false} stroke="var(--chart-grid)" />
              <XAxis
                type="number"
                tick={AXIS}
                tickFormatter={(v) => `${v}%`}
                axisLine={false}
                tickLine={false}
                // Always show the target line, even when every recipe is far below it.
                domain={[0, fcMax]}
                ticks={Array.from({ length: fcMax / fcStep + 1 }, (_, i) => i * fcStep)}
              />
              <YAxis type="category" dataKey="name" tick={AXIS} width={150} axisLine={false} tickLine={false} />
              <Tooltip
                cursor={{ fill: 'var(--hover)' }}
                content={<ChartTooltip format={(d: any) => `${pct(d.value)} · ${STATUS_LABEL[d.status as CostStatus]}`} />}
              />
              <Bar
                dataKey="value"
                radius={[0, 4, 4, 0]}
                maxBarSize={22}
                onClick={(d: any) => nav(`/ricette/${d.id ?? d.payload?.id}`)}
                style={{ cursor: 'pointer' }}
              >
                {fcData.map((d) => (
                  <Cell key={d.id} fill={STATUS_COLOR[d.status]} />
                ))}
                <LabelList dataKey="value" position="right" formatter={(v: any) => pct(Number(v))} style={AXIS} />
              </Bar>
              <ReferenceLine x={target} stroke="var(--chart-ref)" strokeDasharray="4 3" strokeWidth={1.5} />
            </BarChart>
          </ResponsiveContainer>
        </section>

        <section className="card">
          <h3>Margine per porzione (€, IVA esclusa)</h3>
          <ResponsiveContainer width="100%" height={chartHeight(marginData.length)}>
            <BarChart data={marginData} layout="vertical" margin={{ left: 8, right: 56, top: 8, bottom: 8 }} barCategoryGap={6}>
              <CartesianGrid horizontal={false} stroke="var(--chart-grid)" />
              <XAxis type="number" tick={AXIS} tickFormatter={(v) => `€${v}`} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="name" tick={AXIS} width={150} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: 'var(--hover)' }} content={<ChartTooltip format={(d: any) => eur(d.value)} />} />
              <ReferenceLine x={0} stroke="var(--line-strong)" />
              <Bar
                dataKey="value"
                fill={SERIES}
                radius={[0, 4, 4, 0]}
                maxBarSize={22}
                onClick={(d: any) => nav(`/ricette/${d.id ?? d.payload?.id}`)}
                style={{ cursor: 'pointer' }}
              >
                <LabelList dataKey="value" position="right" formatter={(v: any) => eur(Number(v))} style={AXIS} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </section>

        <section className="card">
          <h3>Ingredienti che pesano di più sui costi</h3>
          <p className="muted small">Quota del costo totale per porzione, sommato su tutte le ricette</p>
          {topIngredients.length === 0 ? (
            <p className="muted">Nessun ingrediente nelle ricette.</p>
          ) : (
            <table className="table compact share">
              <tbody>
                {topIngredients.map((t) => (
                  <tr key={t.name}>
                    <td>{t.name}</td>
                    <td className="bar-cell">
                      <div className="share-bar" style={{ width: `${Math.max(t.share, 1)}%` }} />
                    </td>
                    <td className="r nowrap">{pct(t.share)}</td>
                    <td className="r nowrap muted">{eur(t.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  )
}
