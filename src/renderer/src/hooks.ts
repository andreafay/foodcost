import { useCallback, useEffect, useState } from 'react'
import type { Ingredient, Recipe, Settings } from '@shared/types'
import { api, call } from './api'

/** Load data on mount; `reload` refetches. */
export function useLoad<T>(fn: () => Promise<T>, initial: T) {
  const [data, setData] = useState<T>(initial)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(async () => {
    setLoading(true)
    try {
      setData(await fn())
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    reload()
  }, [reload])
  return { data, setData, loading, error, reload }
}

export const DEFAULT_SETTINGS: Settings = { vat_rate: 10, target_food_cost: 30 }

export const useSettings = () => useLoad(() => call(api().settings.get()), DEFAULT_SETTINGS)
export const useIngredients = () => useLoad<Ingredient[]>(() => call(api().ingredients.list()), [])
export const useRecipes = () => useLoad<Recipe[]>(() => call(api().recipes.list()), [])
