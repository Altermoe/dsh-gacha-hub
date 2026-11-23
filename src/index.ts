import type { Context } from '@deepseek-ai/cordis'

export const name = 'gacha-hub'

/**
 * Host entry point for Gacha Hub.
 *
 * Register services, tools, and effects here as features are implemented.
 * Keep registrations owned by `ctx` so unloading the plugin cleans them up.
 */
export function apply(_ctx: Context): void {
  // Intentionally empty: the initial scaffold has no runtime side effects.
}
