import { DISPLAY_UNIT, UNITS, priceInUnit, type Unit, type UnitType } from '@shared/units'

const eurFmt = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' })
const eurFine = new Intl.NumberFormat('it-IT', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 4
})
const numFmt = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 3 })
const pctFmt = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1, minimumFractionDigits: 1 })

export const eur = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? '–' : eurFmt.format(n))
/** Up to 4 decimals, for small unit prices such as €/g. */
export const eurPrecise = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n) ? '–' : eurFine.format(n)
export const num = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? '–' : numFmt.format(n))
export const pct = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n) ? '–' : `${pctFmt.format(n)}%`

export const unitLabel = (u: Unit) => UNITS[u].label

/** "€ 12,50/kg" for an ingredient's current price. */
export function priceLabel(pricePerBase: number, type: UnitType): string {
  const u = DISPLAY_UNIT[type]
  return `${eur(priceInUnit(pricePerBase, u))}/${unitLabel(u)}`
}

/** Parse what a user types in a number field: accepts "12,5" and "12.5". */
export function parseInput(s: string): number {
  const t = s.trim().replace(/\s/g, '')
  if (!t) return NaN
  const normalized = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t
  return Number(normalized)
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '–'
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso.replace(' ', 'T') + 'Z')
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('it-IT')
}
