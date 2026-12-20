import { beforeEach, describe, expect, it } from 'vitest'
import { openDatabase } from '../src/main/db/schema'
import { Repo } from '../src/main/db/repo'
import { summarize } from '@shared/units'

let repo: Repo

beforeEach(() => {
  repo = new Repo(openDatabase(':memory:'))
})

describe('repo', () => {
  it('stores ingredients with prices per base unit and history', () => {
    const f = repo.upsertIngredient({ name: 'Farina 00', category: 'Secco', supplier: '', unit_type: 'weight', price: { price: 25, qty: 25, unit: 'kg' } })
    expect(f.price_per_base_unit).toBeCloseTo(0.001)
    const f2 = repo.upsertIngredient({ ...f, price: { price: 1.2, qty: 1, unit: 'kg' } })
    expect(f2.price_per_base_unit).toBeCloseTo(0.0012)
    expect(f2.prev_price_per_base_unit).toBeCloseTo(0.001)
    expect(repo.priceHistory(f.id)).toHaveLength(2)
    expect(() => repo.upsertIngredient({ name: 'farina 00', category: '', supplier: '', unit_type: 'weight', price: { price: 1, qty: 1, unit: 'kg' } })).toThrow(/Esiste già/)
    expect(() => repo.upsertIngredient({ name: 'Olio', category: '', supplier: '', unit_type: 'volume', price: { price: 1, qty: 1, unit: 'kg' } })).toThrow(/unità/)
  })

  it('saves recipes, blocks deleting used ingredients, duplicates', () => {
    const f = repo.upsertIngredient({ name: 'Farina 00', category: '', supplier: '', unit_type: 'weight', price: { price: 25, qty: 25, unit: 'kg' } })
    const u = repo.upsertIngredient({ name: 'Uova', category: '', supplier: '', unit_type: 'piece', price: { price: 0.3, qty: 1, unit: 'pz' } })
    const r = repo.saveRecipe({
      name: 'Pasta fresca', category: 'Primi', portions: 2, selling_price: 12, vat_rate: 10, notes: '',
      items: [
        { ingredient_id: f.id, quantity: 200, unit: 'g', waste_pct: 0 },
        { ingredient_id: u.id, quantity: 2, unit: 'pz', waste_pct: 0 }
      ]
    })
    const s = summarize(r.items, r.portions, r.selling_price, r.vat_rate, 30)
    expect(s.totalCost).toBeCloseTo(0.8)
    expect(s.costPerPortion).toBeCloseTo(0.4)
    expect(() => repo.saveRecipe({ ...r, id: undefined, items: [{ ingredient_id: u.id, quantity: 1, unit: 'g', waste_pct: 0 }] })).toThrow()
    expect(() => repo.deleteIngredient(f.id)).toThrow(/Pasta fresca/)
    const copy = repo.duplicateRecipe(r.id)
    expect(copy.name).toBe('Pasta fresca (copia)')
    expect(copy.items).toHaveLength(2)
    expect(repo.duplicateRecipe(r.id).name).toBe('Pasta fresca (copia 2)')
    repo.deleteRecipe(r.id)
    expect(repo.listRecipes()).toHaveLength(2)
  })

  it('commits an invoice: updates matched ingredients and creates new ones', () => {
    const f = repo.upsertIngredient({ name: 'Farina 00', category: '', supplier: '', unit_type: 'weight', price: { price: 25, qty: 25, unit: 'kg' } })
    const res = repo.commitInvoice({
      filename: 'f.pdf', supplier: 'Rossi S.r.l.', invoice_date: '2026-12-12',
      lines: [
        { ingredient_id: f.id, name: 'Farina 00', category: '', qty: 25, unit: 'kg', price: 20 },
        { ingredient_id: null, name: 'Latte intero', category: '', qty: 12, unit: 'l', price: 13.8 }
      ]
    })
    expect(res).toMatchObject({ updated: 1, created: 1 })
    expect(repo.getIngredient(f.id)!.price_per_base_unit).toBeCloseTo(0.0008)
    const latte = repo.listIngredients().find((i) => i.name === 'Latte intero')!
    expect(latte.unit_type).toBe('volume')
    expect(latte.supplier).toBe('Rossi S.r.l.')
    expect(repo.priceHistory(f.id)[0]).toMatchObject({ source: 'fattura', supplier: 'Rossi S.r.l.', date: '2026-12-12' })
    // A bad line rolls back the whole invoice.
    expect(() => repo.commitInvoice({
      filename: 'g.pdf', supplier: '', invoice_date: '',
      lines: [
        { ingredient_id: f.id, name: 'Farina 00', category: '', qty: 10, unit: 'kg', price: 1 },
        { ingredient_id: f.id, name: 'Farina 00', category: '', qty: 10, unit: 'l', price: 1 }
      ]
    })).toThrow()
    expect(repo.getIngredient(f.id)!.price_per_base_unit).toBeCloseTo(0.0008)
  })

  it('settings', () => {
    expect(repo.getSettings()).toEqual({ vat_rate: 10, target_food_cost: 30 })
    expect(repo.setSettings({ vat_rate: 22, target_food_cost: 28 })).toEqual({ vat_rate: 22, target_food_cost: 28 })
    expect(() => repo.setSettings({ vat_rate: 10, target_food_cost: 0 })).toThrow()
  })
})
