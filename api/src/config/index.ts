import { loadConfig, type ConfigSources, type LoadedConfig } from './load.ts'
import type { EncoreConfig } from './schema.ts'

// The single way server code reads settings, including secrets and database
// connection details. Loaded lazily on first use, validated once, and frozen;
// the server calls config() at startup so invalid settings fail before it
// listens. Changes take effect on restart (no hot reload).

export type { EncoreConfig, Tier } from './schema.ts'
export type { ConfigSources } from './load.ts'
export { ConfigError, envNameFor } from './load.ts'
export { DEV_FALLBACK_SECRET } from './schema.ts'

let current: LoadedConfig | null = null

type DeepReadonly<T> = T extends object ? { readonly [K in keyof T]: DeepReadonly<T[K]> } : T

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreeze(child)
    Object.freeze(value)
  }
  return value
}

function install(loaded: LoadedConfig): LoadedConfig {
  deepFreeze(loaded)
  const { config: settings } = loaded
  if (!settings.secrets.tokenKey && settings.server.env !== 'test') {
    console.warn(
      'encore: ENCORE_TOKEN_KEY unset; using development fallback encryption key. Never use in production.',
    )
  }
  current = loaded
  return loaded
}

function loaded(): LoadedConfig {
  // Reading the environment is confined to this module.
  return current ?? install(loadConfig({ env: process.env, cwd: process.cwd() }))
}

export function config(): DeepReadonly<EncoreConfig> {
  return loaded().config
}

/** Which file loaded and which variables applied, never their values. */
export function configSources(): ConfigSources {
  return loaded().sources
}

type DeepPartial<T> = T extends object ? { [K in keyof T]?: DeepPartial<T[K]> } : T

const assertNotProduction = (helper: string) => {
  if (process.env.NODE_ENV === 'production') {
    throw new Error(`${helper} is not available in production`)
  }
}

/**
 * Replace the singleton for a test: the environment (without any config file)
 * plus these overrides, validated like any other source. Node's test runner
 * isolates each test file in its own process.
 */
export function setConfigForTesting(overrides: DeepPartial<EncoreConfig>): void {
  assertNotProduction('setConfigForTesting')
  install(loadConfig({ env: process.env, cwd: process.cwd(), overrides }))
}

/** Forget the singleton so the next config() call loads again. */
export function resetConfigForTesting(): void {
  assertNotProduction('resetConfigForTesting')
  current = null
}
