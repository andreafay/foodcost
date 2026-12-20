import type Database from 'better-sqlite3'
import { isCompatible, pricePerBase, parseUnit, unitType, type Unit } from '@shared/units'
import type {
  Ingredient,
  IngredientInput,
  InvoiceCommit,
  PriceHistoryRow,
  Recipe,
  RecipeInput,
  RecipeItemDetail,
  Settings
} from '@shared/types'

type DB = Database.Database

export class UserError extends Error {}

const INGREDIENT_SELECT = `
  SELECT i.*,
    lp.price AS last_price, lp.qty AS last_qty, lp.unit AS last_unit,
    (SELECT ph.price_per_base_unit FROM price_history ph
      WHERE ph.ingredient_id = i.id ORDER BY ph.id DESC LIMIT 1 OFFSET 1) AS prev_price_per_base_unit,
    (SELECT COUNT(DISTINCT ri.recipe_id) FROM recipe_items ri WHERE ri.ingredient_id = i.id) AS recipe_count
  FROM ingredients i
  LEFT JOIN price_history lp ON lp.id = (
    SELECT id FROM price_history WHERE ingredient_id = i.id ORDER BY id DESC LIMIT 1)
`

export class Repo {
  constructor(private db: DB) {}

  // ---------- ingredients ----------

  listIngredients(): Ingredient[] {
    return this.db.prepare(`${INGREDIENT_SELECT} ORDER BY i.name COLLATE NOCASE`).all() as Ingredient[]
  }

  getIngredient(id: number): Ingredient | undefined {
    return this.db.prepare(`${INGREDIENT_SELECT} WHERE i.id = ?`).get(id) as Ingredient | undefined
  }

  upsertIngredient(input: IngredientInput): Ingredient {
    const name = input.name.trim()
    if (!name) throw new UserError('Il nome è obbligatorio')
    if (input.price && !isCompatible(input.price.unit, input.unit_type))
      throw new UserError("L'unità del prezzo non corrisponde al tipo di ingrediente")

    return this.db.transaction(() => {
      const dup = this.db
        .prepare('SELECT id FROM ingredients WHERE name = ? COLLATE NOCASE AND id IS NOT ?')
        .get(name, input.id ?? null)
      if (dup) throw new UserError(`Esiste già un ingrediente chiamato "${name}"`)

      let id = input.id
      if (id) {
        const current = this.getIngredient(id)
        if (!current) throw new UserError('Ingrediente non trovato')
        if (current.unit_type !== input.unit_type) {
          if (current.recipe_count > 0)
            throw new UserError(
              "Non puoi cambiare il tipo di unità: l'ingrediente è usato in ricette"
            )
          if (!input.price) throw new UserError('Cambiando il tipo di unità devi inserire un nuovo prezzo')
        }
        this.db
          .prepare(
            `UPDATE ingredients SET name = ?, category = ?, unit_type = ?, supplier = ?,
             updated_at = datetime('now') WHERE id = ?`
          )
          .run(name, input.category.trim(), input.unit_type, input.supplier.trim(), id)
      } else {
        if (!input.price) throw new UserError('Inserisci un prezzo per il nuovo ingrediente')
        id = Number(
          this.db
            .prepare('INSERT INTO ingredients (name, category, unit_type, supplier) VALUES (?, ?, ?, ?)')
            .run(name, input.category.trim(), input.unit_type, input.supplier.trim()).lastInsertRowid
        )
      }
      if (input.price) this.addPrice(id, input.price.price, input.price.qty, input.price.unit, 'manuale')
      return this.getIngredient(id)!
    })()
  }

  /** Record a price and make it the ingredient's current price. */
  addPrice(
    ingredientId: number,
    price: number,
    qty: number,
    unit: Unit,
    source: 'manuale' | 'fattura',
    invoiceId: number | null = null,
    date?: string
  ): void {
    if (!(price >= 0)) throw new UserError('Prezzo non valido')
    if (!(qty > 0)) throw new UserError('Quantità non valida')
    const ppb = pricePerBase(price, qty, unit)
    this.db
      .prepare(
        `INSERT INTO price_history (ingredient_id, price, qty, unit, price_per_base_unit, source, invoice_id, date)
         VALUES (?, ?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))`
      )
      .run(ingredientId, price, qty, unit, ppb, source, invoiceId, date || null)
    this.db
      .prepare(`UPDATE ingredients SET price_per_base_unit = ?, updated_at = datetime('now') WHERE id = ?`)
      .run(ppb, ingredientId)
  }

  deleteIngredient(id: number): void {
    const used = this.db
      .prepare(
        `SELECT DISTINCT r.name FROM recipe_items ri JOIN recipes r ON r.id = ri.recipe_id
         WHERE ri.ingredient_id = ? ORDER BY r.name`
      )
      .all(id) as { name: string }[]
    if (used.length)
      throw new UserError(`Ingrediente usato nelle ricette: ${used.map((u) => u.name).join(', ')}`)
    this.db.prepare('DELETE FROM ingredients WHERE id = ?').run(id)
  }

  priceHistory(ingredientId: number): PriceHistoryRow[] {
    return this.db
      .prepare(
        `SELECT ph.*, inv.supplier FROM price_history ph
         LEFT JOIN invoices inv ON inv.id = ph.invoice_id
         WHERE ph.ingredient_id = ? ORDER BY ph.id DESC`
      )
      .all(ingredientId) as PriceHistoryRow[]
  }

  // ---------- recipes ----------

  private itemsFor(recipeId: number): RecipeItemDetail[] {
    return this.db
      .prepare(
        `SELECT ri.id, ri.ingredient_id, ri.quantity, ri.unit, ri.waste_pct,
           i.name AS ingredient_name, i.unit_type, i.price_per_base_unit
         FROM recipe_items ri JOIN ingredients i ON i.id = ri.ingredient_id
         WHERE ri.recipe_id = ? ORDER BY ri.position, ri.id`
      )
      .all(recipeId) as RecipeItemDetail[]
  }

  listRecipes(): Recipe[] {
    const rows = this.db.prepare('SELECT * FROM recipes ORDER BY name COLLATE NOCASE').all() as Omit<
      Recipe,
      'items'
    >[]
    return rows.map((r) => ({ ...r, items: this.itemsFor(r.id) }))
  }

  getRecipe(id: number): Recipe | undefined {
    const r = this.db.prepare('SELECT * FROM recipes WHERE id = ?').get(id) as Omit<Recipe, 'items'> | undefined
    return r && { ...r, items: this.itemsFor(r.id) }
  }

  saveRecipe(input: RecipeInput): Recipe {
    const name = input.name.trim()
    if (!name) throw new UserError('Il nome della ricetta è obbligatorio')
    if (!(input.portions > 0)) throw new UserError('Le porzioni devono essere maggiori di zero')
    if (!(input.selling_price >= 0)) throw new UserError('Prezzo di vendita non valido')

    return this.db.transaction(() => {
      const dup = this.db
        .prepare('SELECT id FROM recipes WHERE name = ? COLLATE NOCASE AND id IS NOT ?')
        .get(name, input.id ?? null)
      if (dup) throw new UserError(`Esiste già una ricetta chiamata "${name}"`)

      for (const item of input.items) {
        const ing = this.db.prepare('SELECT name, unit_type FROM ingredients WHERE id = ?').get(item.ingredient_id) as
          | { name: string; unit_type: Ingredient['unit_type'] }
          | undefined
        if (!ing) throw new UserError('Ingrediente non trovato')
        if (!(item.quantity > 0)) throw new UserError(`Quantità non valida per ${ing.name}`)
        if (!isCompatible(item.unit, ing.unit_type))
          throw new UserError(`Unità non compatibile per ${ing.name}`)
      }

      let id = input.id
      const fields = [name, input.category.trim(), input.portions, input.selling_price, input.vat_rate, input.notes]
      if (id) {
        this.db
          .prepare(
            `UPDATE recipes SET name = ?, category = ?, portions = ?, selling_price = ?, vat_rate = ?, notes = ?,
             updated_at = datetime('now') WHERE id = ?`
          )
          .run(...fields, id)
        this.db.prepare('DELETE FROM recipe_items WHERE recipe_id = ?').run(id)
      } else {
        id = Number(
          this.db
            .prepare(
              `INSERT INTO recipes (name, category, portions, selling_price, vat_rate, notes) VALUES (?, ?, ?, ?, ?, ?)`
            )
            .run(...fields).lastInsertRowid
        )
      }
      const ins = this.db.prepare(
        'INSERT INTO recipe_items (recipe_id, ingredient_id, quantity, unit, waste_pct, position) VALUES (?, ?, ?, ?, ?, ?)'
      )
      input.items.forEach((it, i) => ins.run(id, it.ingredient_id, it.quantity, it.unit, it.waste_pct || 0, i))
      return this.getRecipe(id)!
    })()
  }

  deleteRecipe(id: number): void {
    this.db.prepare('DELETE FROM recipes WHERE id = ?').run(id)
  }

  duplicateRecipe(id: number): Recipe {
    const r = this.getRecipe(id)
    if (!r) throw new UserError('Ricetta non trovata')
    let name = `${r.name} (copia)`
    for (let n = 2; this.db.prepare('SELECT 1 FROM recipes WHERE name = ? COLLATE NOCASE').get(name); n++)
      name = `${r.name} (copia ${n})`
    return this.saveRecipe({ ...r, id: undefined, name, items: r.items })
  }

  // ---------- invoices ----------

  commitInvoice(commit: InvoiceCommit): { invoiceId: number; updated: number; created: number } {
    if (!commit.lines.length) throw new UserError('Nessuna riga da importare')
    return this.db.transaction(() => {
      const invoiceId = Number(
        this.db
          .prepare('INSERT INTO invoices (filename, supplier, invoice_date) VALUES (?, ?, ?)')
          .run(commit.filename, commit.supplier.trim(), commit.invoice_date).lastInsertRowid
      )
      let updated = 0
      let created = 0
      for (const line of commit.lines) {
        const unit = parseUnit(line.unit)
        if (!unit) throw new UserError(`Unità non valida per ${line.name}`)
        let id = line.ingredient_id
        if (id == null) {
          const name = line.name.trim()
          if (!name) throw new UserError('Nome ingrediente mancante')
          const existing = this.db.prepare('SELECT id FROM ingredients WHERE name = ? COLLATE NOCASE').get(name) as
            | { id: number }
            | undefined
          if (existing) id = existing.id
          else {
            id = Number(
              this.db
                .prepare('INSERT INTO ingredients (name, category, unit_type, supplier) VALUES (?, ?, ?, ?)')
                .run(name, line.category?.trim() ?? '', unitType(unit), commit.supplier.trim()).lastInsertRowid
            )
            created++
          }
        }
        const ing = this.db.prepare('SELECT name, unit_type FROM ingredients WHERE id = ?').get(id) as
          | { name: string; unit_type: Ingredient['unit_type'] }
          | undefined
        if (!ing) throw new UserError('Ingrediente non trovato')
        if (!isCompatible(unit, ing.unit_type))
          throw new UserError(`"${line.name}": unità ${unit} non compatibile con ${ing.name}`)
        if (line.ingredient_id != null) updated++
        this.addPrice(id, line.price, line.qty, unit, 'fattura', invoiceId, commit.invoice_date || undefined)
        if (commit.supplier.trim())
          this.db.prepare('UPDATE ingredients SET supplier = ? WHERE id = ?').run(commit.supplier.trim(), id)
      }
      return { invoiceId, updated, created }
    })()
  }

  // ---------- settings ----------

  getSettings(): Settings {
    const rows = this.db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[]
    const map = Object.fromEntries(rows.map((r) => [r.key, Number(r.value)]))
    return { vat_rate: map.vat_rate ?? 10, target_food_cost: map.target_food_cost ?? 30 }
  }

  setSettings(s: Settings): Settings {
    if (!(s.target_food_cost > 0 && s.target_food_cost < 100)) throw new UserError('Food cost obiettivo non valido')
    if (!(s.vat_rate >= 0 && s.vat_rate < 100)) throw new UserError('IVA non valida')
    const up = this.db.prepare(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    )
    this.db.transaction(() => {
      up.run('vat_rate', String(s.vat_rate))
      up.run('target_food_cost', String(s.target_food_cost))
    })()
    return this.getSettings()
  }
}
