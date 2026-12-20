import type { UnitType } from '@shared/units'

export const UNIT_TYPE_LABEL: Record<UnitType, string> = {
  weight: 'Peso (kg/g)',
  volume: 'Volume (L/ml)',
  piece: 'Pezzi (pz)'
}

export const NAV = {
  dashboard: 'Dashboard',
  ricette: 'Ricette',
  ingredienti: 'Ingredienti',
  importa: 'Importa fattura',
  impostazioni: 'Impostazioni'
}

export const STATUS_LABEL = {
  ok: 'In target',
  warn: 'Vicino al limite',
  bad: 'Sopra target',
  none: 'Senza prezzo'
}
