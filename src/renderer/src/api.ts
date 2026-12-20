import type { Result } from '@shared/types'

/** Unwrap an IPC result, throwing the (Italian) error message on failure. */
export async function call<T>(p: Promise<Result<T>>): Promise<T> {
  const r = await p
  if (!r.ok) throw new Error(r.error)
  return r.data
}

export const api = () => window.api
