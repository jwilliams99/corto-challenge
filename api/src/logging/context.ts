import { AsyncLocalStorage } from 'node:async_hooks'
import type { LogContext } from './types.ts'

const storage = new AsyncLocalStorage<LogContext>()

export function getLogContext(): LogContext | undefined {
  return storage.getStore()
}

export function runWithLogContext<T>(context: LogContext, fn: () => T): T {
  const parent = storage.getStore()
  const merged: LogContext = parent ? { ...parent, ...context } : { ...context }
  return storage.run(merged, fn)
}
