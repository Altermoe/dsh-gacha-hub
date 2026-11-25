/**
 * Scope UnoCSS's theme-variable preflight to the plugin's own surfaces.
 *
 * The preset emits generic names (`--spacing`, `--radius-md`, `--text-sm-fontSize`)
 * on `:root, :host`; leaving them global would let one plugin's scale leak into
 * the host document or another utility-CSS plugin. Every utility the panel uses
 * renders inside a `.gh-scope` root, so rebinding the block there keeps the
 * values local without duplicating the theme by hand.
 * @param css - the generated utilities stylesheet.
 * @returns the stylesheet with the theme preflight scoped to `.gh-scope`.
 */
export function scopeThemeVariables(css: string): string {
  return css.replace(/:root,\s*:host\s*\{/g, '.gh-scope{')
}
