import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import type { Ingredient, RecipeItemDetail } from '@shared/types'
import { BASE_UNIT, costStatus, lineCost, unitsFor, type Unit } from '@shared/units'
import { api, call } from '../api'
import { NumberInput } from '../components/NumberInput'
import { StatusBadge } from '../components/StatusBadge'
import { useRun } from '../components/Toast'
import { recipeSummary } from '../costing'
import { eur, num, pct, priceLabel, unitLabel } from '../format'
import { useIngredients, useSettings } from '../hooks'
import { STATUS_LABEL } from '../i18n/it'

interface Row {
  key: number
  ingredient_id: number | null
  /** What is typed in the ingredient field. */
  text: string
  quantity: number
  unit: Unit
  waste_pct: number
}

let nextKey = 1
const emptyRow = (): Row => ({ key: nextKey++, ingredient_id: null, text: '', quantity: NaN, unit: 'g', waste_pct: 0 })

export function RicettaEditor() {
  const { id } = useParams()
  const isNew = id === 'nuova'
  const nav = useNavigate()
  const run = useRun()
  const { data: ingredients } = useIngredients()
  const { data: settings, loading: settingsLoading } = useSettings()

  const [loaded, setLoaded] = useState(isNew)
  const [name, setName] = useState('')
  const [category, setCategory] = useState('')
  const [portions, setPortions] = useState(1)
  const [price, setPrice] = useState(NaN)
  const [vat, setVat] = useState(NaN)
  const [notes, setNotes] = useState('')
  const [rows, setRows] = useState<Row[]>([emptyRow()])
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    if (isNew) {
      if (!settingsLoading && Number.isNaN(vat)) setVat(settings.vat_rate)
      return
    }
    call(api().recipes.get(Number(id))).then((r) => {
      if (!r) return nav('/ricette')
      setName(r.name)
      setCategory(r.category)
      setPortions(r.portions)
      setPrice(r.selling_price)
      setVat(r.vat_rate)
      setNotes(r.notes)
      setRows(
        r.items.length
          ? r.items.map((it) => ({
              key: nextKey++,
              ingredient_id: it.ingredient_id,
              text: it.ingredient_name,
              quantity: it.quantity,
              unit: it.unit,
              waste_pct: it.waste_pct
            }))
          : [emptyRow()]
      )
      setLoaded(true)
      setDirty(false)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, settingsLoading])

  const byId = useMemo(() => new Map(ingredients.map((i) => [i.id, i])), [ingredients])
  const byName = useMemo(() => new Map(ingredients.map((i) => [i.name.toLowerCase(), i])), [ingredients])

  const details: (RecipeItemDetail & { key: number })[] = rows.flatMap((r) => {
    const ing = r.ingredient_id != null ? byId.get(r.ingredient_id) : undefined
    if (!ing || !(r.quantity > 0)) return []
    return [
      {
        key: r.key,
        ingredient_id: ing.id,
        quantity: r.quantity,
        unit: r.unit,
        waste_pct: r.waste_pct || 0,
        ingredient_name: ing.name,
        unit_type: ing.unit_type,
        price_per_base_unit: ing.price_per_base_unit
      }
    ]
  })
  const target = settings.target_food_cost
  const s = recipeSummary(
    { portions: portions > 0 ? portions : 1, selling_price: price || 0, vat_rate: vat || 0, items: details },
    target
  )
  const status = costStatus(s.foodCostPct, target)

  const update = (key: number, patch: Partial<Row>) => {
    setDirty(true)
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  }
  const pickIngredient = (key: number, text: string) => {
    const ing: Ingredient | undefined = byName.get(text.trim().toLowerCase())
    setDirty(true)
    setRows((rs) =>
      rs.map((r) => {
        if (r.key !== key) return r
        if (!ing) return { ...r, text, ingredient_id: null }
        const keepUnit = unitsFor(ing.unit_type).includes(r.unit)
        return { ...r, text: ing.name, ingredient_id: ing.id, unit: keepUnit ? r.unit : BASE_UNIT[ing.unit_type] }
      })
    )
  }

  const save = async () => {
    const incomplete = rows.filter((r) => r.text.trim() && (r.ingredient_id == null || !(r.quantity > 0)))
    if (incomplete.length) {
      run(async () => {
        throw new Error(
          `Completa o rimuovi le righe: ${incomplete.map((r) => r.text || '(vuota)').join(', ')}. ` +
            'Ogni riga deve avere un ingrediente esistente e una quantità.'
        )
      })
      return
    }
    const saved = await run(
      () =>
        call(
          api().recipes.save({
            id: isNew ? undefined : Number(id),
            name,
            category,
            portions,
            selling_price: Number.isFinite(price) ? price : 0,
            vat_rate: Number.isFinite(vat) ? vat : 0,
            notes,
            items: details.map(({ ingredient_id, quantity, unit, waste_pct }) => ({
              ingredient_id,
              quantity,
              unit,
              waste_pct
            }))
          })
        ),
      'Ricetta salvata'
    )
    if (saved) {
      setDirty(false)
      if (isNew) nav(`/ricette/${saved.id}`, { replace: true })
    }
  }

  const back = () => {
    if (dirty && !confirm('Ci sono modifiche non salvate. Uscire comunque?')) return
    nav('/ricette')
  }

  if (!loaded) return <div className="page muted">Caricamento…</div>

  return (
    <div className="page editor">
      <header className="page-head">
        <div>
          <button className="link" onClick={back}>
            ← Ricette
          </button>
          <h1>{isNew ? 'Nuova ricetta' : name || 'Ricetta'}</h1>
        </div>
        <div className="actions">
          {!isNew && (
            <button
              onClick={async () => {
                if (dirty && !confirm('Le modifiche non salvate non saranno copiate. Continuare?')) return
                const copy = await run(() => call(api().recipes.duplicate(Number(id))), 'Ricetta duplicata')
                if (copy) nav(`/ricette/${copy.id}`)
              }}
            >
              Duplica ricetta
            </button>
          )}
          <button className="primary" onClick={save}>
            Salva{dirty ? ' *' : ''}
          </button>
        </div>
      </header>

      <div className="editor-grid">
        <div>
          <section className="card">
            <div className="grid4">
              <label className="span2">
                Nome ricetta
                <input
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value)
                    setDirty(true)
                  }}
                  placeholder="es. Tagliatelle al ragù"
                  autoFocus={isNew}
                />
              </label>
              <label>
                Categoria
                <input
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value)
                    setDirty(true)
                  }}
                  placeholder="es. Primi"
                />
              </label>
              <label>
                Porzioni
                <NumberInput
                  value={portions}
                  onChange={(n) => {
                    setPortions(n)
                    setDirty(true)
                  }}
                />
              </label>
              <label>
                Prezzo vendita € (IVA incl.)
                <NumberInput
                  value={price}
                  onChange={(n) => {
                    setPrice(n)
                    setDirty(true)
                  }}
                  placeholder="0,00"
                />
              </label>
              <label>
                IVA %
                <NumberInput
                  value={vat}
                  onChange={(n) => {
                    setVat(n)
                    setDirty(true)
                  }}
                />
              </label>
            </div>
          </section>

          <section className="card">
            <h3>Ingredienti</h3>
            {ingredients.length === 0 && (
              <p className="muted">Prima aggiungi degli ingredienti nella pagina Ingredienti o importando una fattura.</p>
            )}
            <datalist id="ingredient-names">
              {ingredients.map((i) => (
                <option key={i.id} value={i.name}>
                  {priceLabel(i.price_per_base_unit, i.unit_type)}
                </option>
              ))}
            </datalist>
            <table className="table items">
              <thead>
                <tr>
                  <th>Ingrediente</th>
                  <th className="r">Quantità</th>
                  <th>Unità</th>
                  <th className="r" title="Percentuale di scarto (pulitura, cottura…)">
                    Scarto %
                  </th>
                  <th className="r">Prezzo</th>
                  <th className="r">Costo</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const ing = r.ingredient_id != null ? byId.get(r.ingredient_id) : undefined
                  const cost = ing && r.quantity > 0 ? lineCost(r.quantity, r.unit, ing.price_per_base_unit, r.waste_pct) : null
                  return (
                    <tr key={r.key}>
                      <td>
                        <input
                          list="ingredient-names"
                          value={r.text}
                          className={r.text && !ing ? 'invalid' : ''}
                          placeholder="Scegli ingrediente…"
                          onChange={(e) => pickIngredient(r.key, e.target.value)}
                          aria-label="Ingrediente"
                        />
                      </td>
                      <td className="r">
                        <NumberInput
                          value={r.quantity}
                          onChange={(n) => update(r.key, { quantity: n })}
                          className="short"
                          ariaLabel="Quantità"
                        />
                      </td>
                      <td>
                        <select
                          value={r.unit}
                          onChange={(e) => update(r.key, { unit: e.target.value as Unit })}
                          disabled={!ing}
                          aria-label="Unità"
                        >
                          {(ing ? unitsFor(ing.unit_type) : (['g'] as Unit[])).map((u) => (
                            <option key={u} value={u}>
                              {unitLabel(u)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="r">
                        <NumberInput
                          value={r.waste_pct}
                          onChange={(n) => update(r.key, { waste_pct: Number.isFinite(n) ? n : 0 })}
                          className="short"
                          ariaLabel="Scarto %"
                        />
                      </td>
                      <td className="r muted nowrap">{ing ? priceLabel(ing.price_per_base_unit, ing.unit_type) : ''}</td>
                      <td className="r strong">{cost != null ? eur(cost) : ''}</td>
                      <td className="r">
                        <button
                          className="icon"
                          aria-label="Rimuovi riga"
                          onClick={() => {
                            setDirty(true)
                            setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.key !== r.key) : [emptyRow()]))
                          }}
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <button className="link" onClick={() => setRows((rs) => [...rs, emptyRow()])}>
              + Aggiungi ingrediente
            </button>
          </section>

          <section className="card">
            <label>
              Note / procedimento
              <textarea
                rows={4}
                value={notes}
                onChange={(e) => {
                  setNotes(e.target.value)
                  setDirty(true)
                }}
              />
            </label>
          </section>
        </div>

        <aside className={`card summary ${status}`}>
          <h3>Riepilogo</h3>
          <dl>
            <dt>Costo totale ricetta</dt>
            <dd>{eur(s.totalCost)}</dd>
            <dt>Costo per porzione</dt>
            <dd className="big">{eur(s.costPerPortion)}</dd>
            <dt>Prezzo netto (senza IVA)</dt>
            <dd>{eur(s.netPrice)}</dd>
            <dt>Margine per porzione</dt>
            <dd className={`big ${s.margin < 0 ? 'neg' : 'pos'}`}>{eur(s.margin)}</dd>
            <dt>Margine %</dt>
            <dd>{s.netPrice > 0 ? pct(s.marginPct) : '–'}</dd>
            <dt>Food cost</dt>
            <dd>
              <StatusBadge foodCostPct={s.foodCostPct} target={target} />
            </dd>
            <dt>Ricarico</dt>
            <dd>{s.markup != null ? `×${num(Math.round(s.markup * 100) / 100)}` : '–'}</dd>
          </dl>
          <p className={`status-line ${status}`}>
            {STATUS_LABEL[status]} · obiettivo {pct(target)}
          </p>
          {s.costPerPortion > 0 && (
            <div className="suggest">
              <div className="muted">Prezzo suggerito al {pct(target)} di food cost</div>
              <div className="big">{eur(s.suggestedPrice)}</div>
              <button
                className="link"
                onClick={() => {
                  // Round up to the next 50 cents, as on a menu.
                  setPrice(Math.ceil(s.suggestedPrice * 2) / 2)
                  setDirty(true)
                }}
              >
                Usa {eur(Math.ceil(s.suggestedPrice * 2) / 2)}
              </button>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
