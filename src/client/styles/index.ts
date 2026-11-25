// The plugin ships its styles inside the Client bundle: the utility sheet is
// generated at build time from the scanned classes, and the scoped normalize
// sheet rides along as a second inline string. Both are installed once by the
// plugin apply hook and removed when the plugin unloads.
import base from './base.css?inline'
import utilities from 'virtual:uno.css?inline'
import { scopeThemeVariables } from './scope.js'

export const panelCss = `${base}\n${scopeThemeVariables(utilities)}`

/** Install the plugin stylesheet in the host document. */
export function mountStyles(): () => void {
  const style = document.createElement('style')
  style.dataset.dshPlugin = 'dsh-gacha-hub'
  style.textContent = panelCss
  document.head.append(style)
  return () => style.remove()
}
