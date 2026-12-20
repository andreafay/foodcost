import type { Unit, UnitType } from './units'

export interface Ingredient {
  id: number
  name: string
  category: string
  unit_type: UnitType
  /** € per g, ml or pz */
  price_per_base_unit: number
  /** The price as last entered, for display ("€25 per 2 kg"). */
  last_price: number | null
  last_qty: number | null
  last_unit: Unit | null
  /** Previous price_per_base_unit, to show the trend. */
  prev_price_per_base_unit: number | null
  supplier: string
  updated_at: string
  recipe_count: number
}

export interface IngredientInput {
  id?: number
  name: string
  category: string
  unit_type: UnitType
  supplier: string
  /** Optional new price. When present, a price_history row is added. */
  price?: { price: number; qty: number; unit: Unit }
}

export interface PriceHistoryRow {
  id: number
  ingredient_id: number
  price: number
  qty: number
  unit: Unit
  price_per_base_unit: number
  source: 'manuale' | 'fattura'
  invoice_id: number | null
  supplier: string | null
  date: string
}

export interface RecipeItem {
  id?: number
  ingredient_id: number
  quantity: number
  unit: Unit
  waste_pct: number
}

export interface RecipeItemDetail extends RecipeItem {
  ingredient_name: string
  unit_type: UnitType
  price_per_base_unit: number
}

export interface Recipe {
  id: number
  name: string
  category: string
  portions: number
  selling_price: number
  vat_rate: number
  notes: string
  created_at: string
  updated_at: string
  items: RecipeItemDetail[]
}

export interface RecipeInput {
  id?: number
  name: string
  category: string
  portions: number
  selling_price: number
  vat_rate: number
  notes: string
  items: RecipeItem[]
}

export interface Settings {
  vat_rate: number
  target_food_cost: number
}

export interface ParsedInvoiceLine {
  raw: string
  name: string
  qty: number
  unit: Unit
  unitPrice: number
  total: number | null
}

export interface ParsedInvoice {
  filename: string
  supplier: string
  invoice_date: string
  lines: ParsedInvoiceLine[]
  /** Text lines with no recognised item, so the user can see what was skipped. */
  textLineCount: number
  noText: boolean
}

export interface InvoiceCommitLine {
  /** Existing ingredient, or null to create a new one. */
  ingredient_id: number | null
  name: string
  category: string
  qty: number
  unit: Unit
  /** Total price paid for qty × unit. */
  price: number
}

export interface InvoiceCommit {
  filename: string
  supplier: string
  invoice_date: string
  lines: InvoiceCommitLine[]
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: string }
