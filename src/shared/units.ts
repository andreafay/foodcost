// Unit conversion and food-cost math. Pure functions shared by main and renderer.

export type UnitType = 'weight' | 'volume' | 'piece'
export type Unit = 'kg' | 'g' | 'l' | 'ml' | 'cl' | 'pz'

interface UnitDef {
  type: UnitType
  /** How many base units (g, ml, pz) one of this unit is worth. */
  factor: number
  label: string
}

export const UNITS: Record<Unit, UnitDef> = {
  kg: { type: 'weight', factor: 1000, label: 'kg' },
  g: { type: 'weight', factor: 1, label: 'g' },
  l: { type: 'volume', factor: 1000, label: 'L' },
  ml: { type: 'volume', factor: 1, label: 'ml' },
  cl: { type: 'volume', factor: 10, label: 'cl' },
  pz: { type: 'piece', factor: 1, label: 'pz' }
}

export const BASE_UNIT: Record<UnitType, Unit> = { weight: 'g', volume: 'ml', piece: 'pz' }
/** The unit a price is normally quoted in (€/kg, €/L, €/pz). */
export const DISPLAY_UNIT: Record<UnitType, Unit> = { weight: 'kg', volume: 'l', piece: 'pz' }

const ALIASES: Record<string, Unit> = {
  kg: 'kg', kgs: 'kg', chilo: 'kg', chili: 'kg', kilo: 'kg',
  g: 'g', gr: 'g', grammi: 'g', grs: 'g',
  l: 'l', lt: 'l', lit: 'l', litri: 'l', litro: 'l',
  ml: 'ml', cl: 'cl',
  pz: 'pz', pc: 'pz', pcs: 'pz', n: 'pz', nr: 'pz', 'n.': 'pz', cad: 'pz', un: 'pz', cf: 'pz', conf: 'pz'
}

/** Normalise a free-text unit ("Kg", "LT", "nr") to a known unit, or null. */
export function parseUnit(raw: string): Unit | null {
  const key = raw.trim().toLowerCase().replace(/\.$/, '')
  return ALIASES[key] ?? ALIASES[raw.trim().toLowerCase()] ?? null
}

export function unitType(unit: Unit): UnitType {
  return UNITS[unit].type
}

export function unitsFor(type: UnitType): Unit[] {
  return (Object.keys(UNITS) as Unit[]).filter((u) => UNITS[u].type === type)
}

export function isCompatible(unit: Unit, type: UnitType): boolean {
  return UNITS[unit].type === type
}

/** Convert a quantity to the base unit of its type (g, ml, pz). */
export function toBase(qty: number, unit: Unit): number {
  return qty * UNITS[unit].factor
}

/** €25 for 2 kg → 0.0125 €/g */
export function pricePerBase(price: number, qty: number, unit: Unit): number {
  const base = toBase(qty, unit)
  if (!(base > 0)) throw new Error('Quantità non valida')
  return price / base
}

/** 0.0125 €/g shown per kg → 12.5 */
export function priceInUnit(pricePerBaseUnit: number, unit: Unit): number {
  return pricePerBaseUnit * UNITS[unit].factor
}

export function lineCost(qty: number, unit: Unit, pricePerBaseUnit: number, wastePct = 0): number {
  const waste = Math.min(Math.max(wastePct, 0), 99)
  return (toBase(qty, unit) * pricePerBaseUnit) / (1 - waste / 100)
}

export interface CostLine {
  quantity: number
  unit: Unit
  price_per_base_unit: number
  waste_pct: number
}

export interface CostSummary {
  totalCost: number
  costPerPortion: number
  netPrice: number
  margin: number
  marginPct: number
  foodCostPct: number | null
  markup: number | null
  suggestedPrice: number
}

export function netPrice(grossPrice: number, vatPct: number): number {
  return grossPrice / (1 + vatPct / 100)
}

/** Selling price (VAT included) that hits the target food cost %. */
export function suggestedPrice(costPerPortion: number, targetPct: number, vatPct: number): number {
  if (!(targetPct > 0)) return 0
  return (costPerPortion / (targetPct / 100)) * (1 + vatPct / 100)
}

export function summarize(
  lines: CostLine[],
  portions: number,
  grossPrice: number,
  vatPct: number,
  targetPct: number
): CostSummary {
  const totalCost = lines.reduce(
    (s, l) => s + lineCost(l.quantity, l.unit, l.price_per_base_unit, l.waste_pct),
    0
  )
  const p = portions > 0 ? portions : 1
  const costPerPortion = totalCost / p
  const net = netPrice(grossPrice || 0, vatPct || 0)
  const margin = net - costPerPortion
  return {
    totalCost,
    costPerPortion,
    netPrice: net,
    margin,
    marginPct: net > 0 ? (margin / net) * 100 : 0,
    foodCostPct: net > 0 ? (costPerPortion / net) * 100 : null,
    markup: costPerPortion > 0 ? net / costPerPortion : null,
    suggestedPrice: suggestedPrice(costPerPortion, targetPct, vatPct || 0)
  }
}

export type CostStatus = 'ok' | 'warn' | 'bad' | 'none'

/** green ≤ target, amber up to +5 points, red above. */
export function costStatus(foodCostPct: number | null, targetPct: number): CostStatus {
  if (foodCostPct == null) return 'none'
  if (foodCostPct <= targetPct) return 'ok'
  if (foodCostPct <= targetPct + 5) return 'warn'
  return 'bad'
}
