import type {
  Ingredient, IngredientInput, InvoiceCommit, ParsedInvoice, PriceHistoryRow,
  Recipe, RecipeInput, Result, Settings
} from '@shared/types'

type P<T> = Promise<Result<T>>

export interface Api {
  ingredients: {
    list(): P<Ingredient[]>
    get(id: number): P<Ingredient | null>
    upsert(input: IngredientInput): P<Ingredient>
    delete(id: number): P<void>
    history(id: number): P<PriceHistoryRow[]>
  }
  recipes: {
    list(): P<Recipe[]>
    get(id: number): P<Recipe | null>
    save(input: RecipeInput): P<Recipe>
    delete(id: number): P<void>
    duplicate(id: number): P<Recipe>
  }
  invoice: {
    /** Opens a file dialog; data is null if cancelled. */
    pick(): P<ParsedInvoice | null>
    parse(path: string): P<ParsedInvoice>
    commit(commit: InvoiceCommit): P<{ invoiceId: number; updated: number; created: number }>
    pathForFile(file: File): string
  }
  settings: { get(): P<Settings>; set(s: Settings): P<Settings> }
  db: { backup(): P<string | null>; restore(): P<string | null> }
}
