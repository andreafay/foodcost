import type { Recipe, RecipeItemDetail } from '@shared/types'
import { summarize, type CostSummary } from '@shared/units'

export function recipeSummary(r: Pick<Recipe, 'portions' | 'selling_price' | 'vat_rate'> & { items: RecipeItemDetail[] }, target: number): CostSummary {
  return summarize(r.items, r.portions, r.selling_price, r.vat_rate, target)
}
