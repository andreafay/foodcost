import { useEffect, useState } from 'react'
import { api, call } from '../api'
import { NumberInput } from '../components/NumberInput'
import { useRun } from '../components/Toast'
import { useSettings } from '../hooks'

export function Impostazioni() {
  const { data, loading, reload } = useSettings()
  const [vat, setVat] = useState(NaN)
  const [target, setTarget] = useState(NaN)
  const run = useRun()

  useEffect(() => {
    if (!loading) {
      setVat(data.vat_rate)
      setTarget(data.target_food_cost)
    }
  }, [loading, data])

  return (
    <div className="page narrow">
      <header className="page-head">
        <h1>Impostazioni</h1>
      </header>

      <section className="card">
        <h3>Calcolo</h3>
        <form
          className="form"
          onSubmit={async (e) => {
            e.preventDefault()
            const ok = await run(
              () => call(api().settings.set({ vat_rate: vat, target_food_cost: target })),
              'Impostazioni salvate'
            )
            if (ok) reload()
          }}
        >
          <div className="grid2">
            <label>
              IVA predefinita per nuove ricette (%)
              <NumberInput value={vat} onChange={setVat} />
            </label>
            <label>
              Food cost obiettivo (%)
              <NumberInput value={target} onChange={setTarget} />
            </label>
          </div>
          <p className="muted small">
            Il food cost è calcolato sul prezzo di vendita senza IVA. Le ricette sotto l'obiettivo sono verdi, fino a 5
            punti sopra sono gialle, oltre sono rosse.
          </p>
          <footer>
            <button type="submit" className="primary">
              Salva
            </button>
          </footer>
        </form>
      </section>

      <section className="card">
        <h3>Backup dei dati</h3>
        <p className="muted small">
          Tutti i dati sono salvati in un database locale su questo computer. Fai un backup regolarmente.
        </p>
        <div className="actions">
          <button
            onClick={async () => {
              const path = await run(() => call(api().db.backup()))
              if (path) run(async () => path, `Backup salvato in ${path}`)
            }}
          >
            Esporta backup…
          </button>
          <button
            className="danger"
            onClick={async () => {
              if (!confirm('Il ripristino sostituisce tutti i dati attuali con quelli del backup. Continuare?')) return
              const path = await run(() => call(api().db.restore()))
              if (path) {
                await run(async () => path, 'Backup ripristinato')
                reload()
              }
            }}
          >
            Ripristina da backup…
          </button>
        </div>
      </section>
    </div>
  )
}
