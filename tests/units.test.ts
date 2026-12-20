import { describe, expect, it } from 'vitest'
import {
  toBase, pricePerBase, priceInUnit, lineCost, summarize, suggestedPrice, netPrice,
  parseUnit, costStatus, unitsFor
} from '@shared/units'

describe('units', () => {
  it('converts to base units', () => {
    expect(toBase(2, 'kg')).toBe(2000)
    expect(toBase(1.5, 'l')).toBe(1500)
    expect(toBase(25, 'cl')).toBe(250)
    expect(toBase(3, 'pz')).toBe(3)
  })
  it('parses aliases', () => {
    expect(parseUnit('KG')).toBe('kg')
    expect(parseUnit('Gr')).toBe('g')
    expect(parseUnit('LT')).toBe('l')
    expect(parseUnit('nr')).toBe('pz')
    expect(parseUnit('n.')).toBe('pz')
    expect(parseUnit('farina')).toBeNull()
  })
  it('lists compatible units', () => {
    expect(unitsFor('weight')).toEqual(['kg', 'g'])
  })
  it('computes price per base unit and back', () => {
    const ppb = pricePerBase(25, 2, 'kg')
    expect(ppb).toBeCloseTo(0.0125)
    expect(priceInUnit(ppb, 'kg')).toBeCloseTo(12.5)
    expect(() => pricePerBase(10, 0, 'kg')).toThrow()
  })
  it('computes line cost with waste', () => {
    expect(lineCost(200, 'g', 0.001, 0)).toBeCloseTo(0.2)
    expect(lineCost(200, 'g', 0.001, 20)).toBeCloseTo(0.25)
  })
})

describe('summary', () => {
  // Pasta fresca: 200 g flour at €1/kg, 2 eggs at €0.30, 2 portions, €12 with VAT 10%
  const s = summarize(
    [
      { quantity: 200, unit: 'g', price_per_base_unit: 0.001, waste_pct: 0 },
      { quantity: 2, unit: 'pz', price_per_base_unit: 0.3, waste_pct: 0 }
    ],
    2, 12, 10, 30
  )
  it('cost and margin', () => {
    expect(s.totalCost).toBeCloseTo(0.8)
    expect(s.costPerPortion).toBeCloseTo(0.4)
    expect(s.netPrice).toBeCloseTo(10.909, 3)
    expect(s.margin).toBeCloseTo(10.509, 3)
    expect(s.foodCostPct).toBeCloseTo(3.667, 3)
    expect(s.markup).toBeCloseTo(27.27, 2)
  })
  it('suggested price at target', () => {
    expect(suggestedPrice(3, 30, 10)).toBeCloseTo(11)
    expect(netPrice(11, 10)).toBeCloseTo(10)
  })
  it('handles zero price', () => {
    const z = summarize([], 0, 0, 10, 30)
    expect(z.foodCostPct).toBeNull()
    expect(z.markup).toBeNull()
  })
  it('status colors', () => {
    expect(costStatus(28, 30)).toBe('ok')
    expect(costStatus(34, 30)).toBe('warn')
    expect(costStatus(36, 30)).toBe('bad')
    expect(costStatus(null, 30)).toBe('none')
  })
})
