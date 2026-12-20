import { useMemo, useState } from 'react'
import type { Ingredient, PriceHistoryRow } from '@shared/types'
import { BASE_UNIT, DISPLAY_UNIT, pricePerBase, unitsFor, type Unit, type UnitType } from '@shared/units'
import { api, call } from '../api'
import { Modal } from '../components/Modal'
import { NumberInput } from '../components/NumberInput'
import { useRun } from '../components/Toast'
import { eur, eurPrecise, formatDate, num, pct, priceLabel, unitLabel } from '../format'
import { useIngredients, useLoad } from '../hooks'
import { UNIT_TYPE_LABEL } from '../i18n/it'

function Trend({ ing }: { ing: Ingredient }) {
  if (ing.prev_price_per_base_unit == null || ing.prev_price_per_base_unit === 0) return null
  const change = (ing.price_per_base_unit / ing.prev_price_per_base_unit - 1) * 100
  if (Math.abs(change) < 0.05) return <span className="trend flat">=</span>
  return (
    <span className={`trend ${change > 0 ? 'up' : 'down'}`} title="Rispetto al prezzo precedente">
      {change > 0 ? '▲' : '▼'} {pct(Math.abs(change))}
    </span>
  )
}

export function Ingredienti() {
  const { data: ingredients, reload } = useIngredients()
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Ingredient | 'new' | null>(null)
  const run = useRun()

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q
      ? ingredients.filter((i) => `${i.name} ${i.category} ${i.supplier}`.toLowerCase().includes(q))
      : ingredients
  }, [ingredients, query])

  const remove = async (ing: Ingredient) => {
    if (!confirm(`Eliminare "${ing.name}" e il suo storico prezzi?`)) return
    const ok = await run(() => call(api().ingredients.delete(ing.id)), 'Ingrediente eliminato')
    if (ok !== undefined) reload()
  }

  return (
    <div className="page">
      <header className="page-head">
        <h1>Ingredienti</h1>
        <div className="actions">
          <input
            type="search"
            placeholder="Cerca per nome, categoria, fornitore…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className="primary" onClick={() => setEditing('new')}>
            + Nuovo ingrediente
          </button>
        </div>
      </header>

      {ingredients.length === 0 ? (
        <div className="empty">
          <p>Nessun ingrediente ancora.</p>
          <p className="muted">Aggiungili a mano oppure importa una fattura PDF.</p>
        </div>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Nome</th>
              <th>Categoria</th>
              <th>Fornitore</th>
              <th className="r">Prezzo</th>
              <th className="r">Per unità base</th>
              <th className="r">Ultimo acquisto</th>
              <th className="r">Ricette</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {filtered.map((i) => (
              <tr key={i.id} className="clickable" onClick={() => setEditing(i)}>
                <td className="strong">{i.name}</td>
                <td>{i.category || <span className="muted">–</span>}</td>
                <td>{i.supplier || <span className="muted">–</span>}</td>
                <td className="r">
                  {priceLabel(i.price_per_base_unit, i.unit_type)} <Trend ing={i} />
                </td>
                <td className="r muted">
                  {eurPrecise(i.price_per_base_unit)}/{unitLabel(BASE_UNIT[i.unit_type])}
                </td>
                <td className="r muted">
                  {i.last_price != null && i.last_unit
                    ? `${eur(i.last_price)} per ${num(i.last_qty)} ${unitLabel(i.last_unit)}`
                    : '–'}
                </td>
                <td className="r">{i.recipe_count}</td>
                <td className="r">
                  <button
                    className="link danger"
                    onClick={(e) => {
                      e.stopPropagation()
                      remove(i)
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

      {editing && (
        <IngredientForm
          ingredient={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            reload()
          }}
        />
      )}
    </div>
  )
}

function IngredientForm({
  ingredient,
  onClose,
  onSaved
}: {
  ingredient: Ingredient | null
  onClose: () => void
  onSaved: () => void
}) {
  const run = useRun()
  const [name, setName] = useState(ingredient?.name ?? '')
  const [category, setCategory] = useState(ingredient?.category ?? '')
  const [supplier, setSupplier] = useState(ingredient?.supplier ?? '')
  const [type, setType] = useState<UnitType>(ingredient?.unit_type ?? 'weight')
  const [changePrice, setChangePrice] = useState(!ingredient)
  const [price, setPrice] = useState(NaN)
  const [qty, setQty] = useState(1)
  const [unit, setUnit] = useState<Unit>(DISPLAY_UNIT[ingredient?.unit_type ?? 'weight'])
  const history = useLoad<PriceHistoryRow[]>(
    () => (ingredient ? call(api().ingredients.history(ingredient.id)) : Promise.resolve([])),
    []
  )

  const priceNeeded = changePrice || (ingredient != null && ingredient.unit_type !== type)
  const preview = priceNeeded && price >= 0 && qty > 0 ? pricePerBase(price, qty, unit) : null

  const save = async () => {
    const saved = await run(
      () =>
        call(
          api().ingredients.upsert({
            id: ingredient?.id,
            name,
            category,
            supplier,
            unit_type: type,
            price: priceNeeded ? { price, qty, unit } : undefined
          })
        ),
      ingredient ? 'Ingrediente aggiornato' : 'Ingrediente aggiunto'
    )
    if (saved) onSaved()
  }

  return (
    <Modal title={ingredient ? `Modifica: ${ingredient.name}` : 'Nuovo ingrediente'} onClose={onClose} wide={!!ingredient}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <div className="grid2">
          <label>
            Nome
            <input value={name} onChange={(e) => setName(e.target.value)} autoFocus required />
          </label>
          <label>
            Tipo di unità
            <select
              value={type}
              onChange={(e) => {
                const t = e.target.value as UnitType
                setType(t)
                setUnit(DISPLAY_UNIT[t])
              }}
              disabled={!!ingredient && ingredient.recipe_count > 0}
              title={ingredient && ingredient.recipe_count > 0 ? 'Usato in ricette: non modificabile' : undefined}
            >
              {(Object.keys(UNIT_TYPE_LABEL) as UnitType[]).map((t) => (
                <option key={t} value={t}>
                  {UNIT_TYPE_LABEL[t]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Categoria
            <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="es. Latticini" />
          </label>
          <label>
            Fornitore
            <input value={supplier} onChange={(e) => setSupplier(e.target.value)} />
          </label>
        </div>

        {ingredient && (
          <label className="check">
            <input
              type="checkbox"
              checked={priceNeeded}
              disabled={ingredient.unit_type !== type}
              onChange={(e) => setChangePrice(e.target.checked)}
            />
            Registra un nuovo prezzo (attuale: {priceLabel(ingredient.price_per_base_unit, ingredient.unit_type)})
          </label>
        )}

        {priceNeeded && (
          <fieldset className="price-row">
            <legend>Prezzo d'acquisto</legend>
            <span>€</span>
            <NumberInput value={price} onChange={setPrice} placeholder="25,00" ariaLabel="Prezzo" />
            <span>per</span>
            <NumberInput value={qty} onChange={setQty} ariaLabel="Quantità" />
            <select value={unit} onChange={(e) => setUnit(e.target.value as Unit)} aria-label="Unità">
              {unitsFor(type).map((u) => (
                <option key={u} value={u}>
                  {unitLabel(u)}
                </option>
              ))}
            </select>
            <span className="muted preview">
              {preview != null ? `= ${priceLabel(preview, type)} · ${eurPrecise(preview)}/${unitLabel(BASE_UNIT[type])}` : ''}
            </span>
          </fieldset>
        )}

        <footer>
          <button type="button" onClick={onClose}>
            Annulla
          </button>
          <button type="submit" className="primary">
            Salva
          </button>
        </footer>
      </form>

      {ingredient && (
        <section className="history">
          <h3>Storico prezzi</h3>
          {history.data.length === 0 ? (
            <p className="muted">Nessun prezzo registrato.</p>
          ) : (
            <table className="table compact">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Origine</th>
                  <th className="r">Pagato</th>
                  <th className="r">Prezzo unitario</th>
                </tr>
              </thead>
              <tbody>
                {history.data.map((h) => (
                  <tr key={h.id}>
                    <td>{formatDate(h.date)}</td>
                    <td>
                      {h.source === 'fattura' ? `Fattura${h.supplier ? ` · ${h.supplier}` : ''}` : 'Manuale'}
                    </td>
                    <td className="r">
                      {eur(h.price)} per {num(h.qty)} {unitLabel(h.unit)}
                    </td>
                    <td className="r">{priceLabel(h.price_per_base_unit, ingredient.unit_type)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </Modal>
  )
}
