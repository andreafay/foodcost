import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Ingredient, ParsedInvoice } from '@shared/types'
import { DISPLAY_UNIT, UNITS, pricePerBase, unitType, type Unit } from '@shared/units'
import { api, call } from '../api'
import { NumberInput } from '../components/NumberInput'
import { useRun, useToast } from '../components/Toast'
import { eur, priceLabel, unitLabel } from '../format'
import { useIngredients } from '../hooks'

interface Row {
  key: number
  include: boolean
  raw: string
  name: string
  qty: number
  unit: Unit
  /** Line total paid. */
  total: number
  /** Ingredient id, or 'new' to create one named `name`. */
  match: number | 'new'
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1)

/** Best existing ingredient for an invoice description, by shared words. */
export function bestMatch(name: string, unit: Unit, ingredients: Ingredient[]): Ingredient | null {
  const words = new Set(norm(name))
  let best: Ingredient | null = null
  let bestScore = 0
  for (const ing of ingredients) {
    if (ing.unit_type !== unitType(unit)) continue
    const iw = norm(ing.name)
    if (!iw.length) continue
    const shared = iw.filter((w) => words.has(w)).length
    // How much of the ingredient name appears in the invoice line.
    const score = shared / iw.length - (iw.length - shared) * 0.05
    if (score > bestScore) {
      bestScore = score
      best = ing
    }
  }
  return bestScore >= 0.6 ? best : null
}

let nextKey = 1
const UNIT_OPTIONS = Object.keys(UNITS) as Unit[]

export function ImportaFattura() {
  const { data: ingredients, reload } = useIngredients()
  const [parsed, setParsed] = useState<ParsedInvoice | null>(null)
  const [supplier, setSupplier] = useState('')
  const [date, setDate] = useState('')
  const [rows, setRows] = useState<Row[]>([])
  const [busy, setBusy] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const run = useRun()
  const toast = useToast()
  const nav = useNavigate()

  const load = (inv: ParsedInvoice | null | undefined) => {
    if (!inv) return
    setParsed(inv)
    setSupplier(inv.supplier)
    setDate(inv.invoice_date)
    setRows(
      inv.lines.map((l) => {
        const m = bestMatch(l.name, l.unit, ingredients)
        return {
          key: nextKey++,
          include: true,
          raw: l.raw,
          name: l.name,
          qty: l.qty,
          unit: l.unit,
          total: Math.round((l.total ?? l.qty * l.unitPrice) * 100) / 100,
          match: m ? m.id : 'new'
        }
      })
    )
    if (inv.noText) toast('Nessun testo trovato nel PDF: probabilmente è una scansione. Inserisci i prezzi a mano.', 'error')
    else if (!inv.lines.length) toast('Nessuna riga prodotto riconosciuta. Puoi aggiungerle a mano qui sotto.', 'error')
  }

  const withBusy = async (fn: () => Promise<ParsedInvoice | null>) => {
    setBusy(true)
    load(await run(fn))
    setBusy(false)
  }
  const pick = () => withBusy(() => call(api().invoice.pick()))
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    const file = e.dataTransfer.files[0]
    if (!file) return
    const path = api().invoice.pathForFile(file)
    withBusy(() => call(api().invoice.parse(path)))
  }

  const update = (key: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)))

  const byId = new Map(ingredients.map((i) => [i.id, i]))
  const problem = (r: Row): string | null => {
    if (!r.name.trim()) return 'Nome mancante'
    if (!(r.qty > 0)) return 'Quantità non valida'
    if (!(r.total >= 0)) return 'Prezzo non valido'
    if (r.match !== 'new') {
      const ing = byId.get(r.match)
      if (ing && ing.unit_type !== unitType(r.unit)) return `Unità non compatibile con ${ing.name}`
    }
    return null
  }
  const included = rows.filter((r) => r.include)
  const errors = included.filter((r) => problem(r))

  const commit = async () => {
    if (!included.length) return toast('Seleziona almeno una riga', 'error')
    if (errors.length) return toast('Correggi le righe evidenziate prima di salvare', 'error')
    const res = await run(() =>
      call(
        api().invoice.commit({
          filename: parsed?.filename ?? 'manuale',
          supplier,
          invoice_date: date,
          lines: included.map((r) => ({
            ingredient_id: r.match === 'new' ? null : r.match,
            name: r.name,
            category: '',
            qty: r.qty,
            unit: r.unit,
            price: r.total
          }))
        })
      )
    )
    if (res) {
      toast(`Fattura importata: ${res.updated} prezzi aggiornati, ${res.created} nuovi ingredienti`)
      setParsed(null)
      setRows([])
      reload()
      nav('/ingredienti')
    }
  }

  return (
    <div className="page">
      <header className="page-head">
        <h1>Importa fattura</h1>
        {parsed && (
          <div className="actions">
            <button
              onClick={() => {
                setParsed(null)
                setRows([])
              }}
            >
              Annulla
            </button>
            <button className="primary" onClick={commit} disabled={!included.length}>
              Salva {included.length} prezzi
            </button>
          </div>
        )}
      </header>

      {!parsed ? (
        <div
          className={`dropzone ${dragOver ? 'over' : ''}`}
          onDragOver={(e) => {
            e.preventDefault()
            setDragOver(true)
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
        >
          <p className="big">Trascina qui una fattura PDF</p>
          <p className="muted">oppure</p>
          <button className="primary" onClick={pick} disabled={busy}>
            {busy ? 'Lettura in corso…' : 'Scegli file…'}
          </button>
          <p className="muted small">
            Il PDF viene letto sul tuo computer. Controlla e correggi le righe prima di salvare: i prezzi aggiornati
            ricalcolano subito il costo delle ricette.
          </p>
        </div>
      ) : (
        <>
          <section className="card grid3">
            <label>
              File
              <input value={parsed.filename} readOnly />
            </label>
            <label>
              Fornitore
              <input value={supplier} onChange={(e) => setSupplier(e.target.value)} />
            </label>
            <label>
              Data fattura
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
          </section>

          <p className="muted small">
            {rows.length} righe riconosciute su {parsed.textLineCount} righe di testo. Abbina ogni riga a un ingrediente
            esistente oppure creane uno nuovo.
          </p>

          <table className="table review">
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label="Seleziona tutte"
                    checked={rows.length > 0 && rows.every((r) => r.include)}
                    onChange={(e) => setRows((rs) => rs.map((r) => ({ ...r, include: e.target.checked })))}
                  />
                </th>
                <th>Descrizione fattura</th>
                <th className="r">Quantità</th>
                <th>Unità</th>
                <th className="r">Totale riga €</th>
                <th className="r">Prezzo</th>
                <th>Ingrediente</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const err = r.include ? problem(r) : null
                const unitPrice = r.qty > 0 && r.total >= 0 ? pricePerBase(r.total, r.qty, r.unit) : null
                const t = unitType(r.unit)
                const ing = r.match === 'new' ? undefined : byId.get(r.match)
                const change =
                  ing && unitPrice != null && ing.price_per_base_unit > 0
                    ? (unitPrice / ing.price_per_base_unit - 1) * 100
                    : null
                return (
                  <tr key={r.key} className={`${r.include ? '' : 'excluded'} ${err ? 'error' : ''}`} title={r.raw}>
                    <td>
                      <input
                        type="checkbox"
                        checked={r.include}
                        onChange={(e) => update(r.key, { include: e.target.checked })}
                        aria-label="Includi riga"
                      />
                    </td>
                    <td>
                      <input value={r.name} onChange={(e) => update(r.key, { name: e.target.value })} />
                      {err && <div className="err-text">{err}</div>}
                    </td>
                    <td className="r">
                      <NumberInput value={r.qty} onChange={(n) => update(r.key, { qty: n })} className="short" />
                    </td>
                    <td>
                      <select value={r.unit} onChange={(e) => update(r.key, { unit: e.target.value as Unit })}>
                        {UNIT_OPTIONS.map((u) => (
                          <option key={u} value={u}>
                            {unitLabel(u)}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="r">
                      <NumberInput value={r.total} onChange={(n) => update(r.key, { total: n })} className="short" />
                    </td>
                    <td className="r nowrap">
                      {unitPrice != null ? priceLabel(unitPrice, t) : '–'}
                      {change != null && Math.abs(change) >= 0.5 && (
                        <div className={`trend ${change > 0 ? 'up' : 'down'}`}>
                          {change > 0 ? '▲' : '▼'} {Math.abs(change).toFixed(1).replace('.', ',')}% vs attuale
                        </div>
                      )}
                    </td>
                    <td>
                      <select
                        value={String(r.match)}
                        onChange={(e) =>
                          update(r.key, { match: e.target.value === 'new' ? 'new' : Number(e.target.value) })
                        }
                      >
                        <option value="new">+ Nuovo: "{r.name}"</option>
                        {ingredients
                          .filter((i) => i.unit_type === t)
                          .map((i) => (
                            <option key={i.id} value={i.id}>
                              {i.name} ({priceLabel(i.price_per_base_unit, i.unit_type)})
                            </option>
                          ))}
                      </select>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <button
            className="link"
            onClick={() =>
              setRows((rs) => [
                ...rs,
                { key: nextKey++, include: true, raw: '', name: '', qty: 1, unit: DISPLAY_UNIT.weight, total: NaN, match: 'new' }
              ])
            }
          >
            + Aggiungi riga manualmente
          </button>
          {included.length > 0 && (
            <p className="muted small">
              Totale righe selezionate: {eur(included.reduce((s, r) => s + (Number.isFinite(r.total) ? r.total : 0), 0))}
            </p>
          )}
        </>
      )}
    </div>
  )
}
