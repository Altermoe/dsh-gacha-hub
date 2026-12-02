// The plugin ships its styles inside the Client bundle: the utility sheet is
// generated at build time from the scanned classes. The scoped normalize and
// game icon styles are bundled alongside it.
import base from './base.css?inline'
import gameIcons from './game-icons.css?inline'
import utilities from 'virtual:uno.css?inline'
import { scopeThemeVariables } from './scope.js'

export const panelCss = `${base}\n${gameIcons}\n${scopeThemeVariables(utilities)}`

/** Install the plugin stylesheet in the host document. */
export function mountStyles(): () => void {
  const style = document.createElement('style')
  style.dataset.dshPlugin = 'dsh-gacha-hub'
  style.textContent = panelCss
  document.head.append(style)
  return () => style.remove()
}
