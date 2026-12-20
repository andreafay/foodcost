import { describe, expect, it } from 'vitest'
import { parseNumber, parseLine, parseDate, parseSupplier } from '../src/main/pdf/parse'

describe('parseNumber', () => {
  it('handles Italian formats', () => {
    expect(parseNumber('1.234,56')).toBe(1234.56)
    expect(parseNumber('2,500')).toBe(2.5)
    expect(parseNumber('0,80')).toBe(0.8)
    expect(parseNumber('€12,50')).toBe(12.5)
    expect(parseNumber('4.20')).toBe(4.2)
    expect(parseNumber('1.250')).toBe(1250)
    expect(parseNumber('abc')).toBeNull()
    expect(parseNumber('12/05/2026')).toBeNull()
  })
})

describe('parseLine', () => {
  it('quantity before unit', () => {
    const l = parseLine('Mozzarella fior di latte 2,500 KG 4,20 10,50')!
    expect(l.name).toBe('Mozzarella fior di latte')
    expect(l.qty).toBe(2.5)
    expect(l.unit).toBe('kg')
    expect(l.unitPrice).toBe(4.2)
    expect(l.total).toBe(10.5)
  })
  it('unit before quantity, with article code and VAT column', () => {
    const l = parseLine('A00123 Farina 00 KG 25 0,80 20,00 4%')!
    expect(l.name).toBe('Farina 00')
    expect(l.qty).toBe(25)
    expect(l.unit).toBe('kg')
    expect(l.unitPrice).toBe(0.8)
    expect(l.total).toBe(20)
  })
  it('attached unit and pieces', () => {
    const l = parseLine('Uova fresche cat. A 30PZ 0,30 9,00')!
    expect(l.qty).toBe(30)
    expect(l.unit).toBe('pz')
    expect(l.total).toBe(9)
  })
  it('discount column gives effective price', () => {
    const l = parseLine('Olio EVO LT 5 10,00 10,00 45,00')!
    expect(l.unit).toBe('l')
    expect(l.total).toBe(45)
    expect(l.unitPrice).toBe(9)
  })
  it('weight in name is not taken as the unit', () => {
    const l = parseLine('Passata di pomodoro 700g NR 12 1,10 13,20')!
    expect(l.name).toBe('Passata di pomodoro 700g')
    expect(l.unit).toBe('pz')
    expect(l.qty).toBe(12)
  })
  it('skips totals and headers', () => {
    expect(parseLine('Totale imponibile 1.234,56')).toBeNull()
    expect(parseLine('IVA 10% 123,45')).toBeNull()
    expect(parseLine('Descrizione UM Qtà Prezzo Importo')).toBeNull()
  })
})

describe('header', () => {
  const lines = ['Rossi Alimentari S.r.l.', 'Via Roma 1, Milano', 'Fattura n. 123 del 05/03/2026']
  it('finds supplier and date', () => {
    expect(parseSupplier(lines)).toBe('Rossi Alimentari S.r.l.')
    expect(parseDate(lines)).toBe('2026-03-05')
  })
})
