import type { Context } from '@deepseek-ai/cordis'
import type { ComponentType } from 'react'
import { connectHub, type ClientRpc } from './bridge.js'
import { dictionaries, type Translate } from './copy.js'
import { Panel, type PanelConfig } from './Panel.js'
import { Preferences, type PreferencesProps } from './Preferences.js'
import { mountStyles } from './styles/index.js'

const id = 'dsh-gacha-hub'
const kind = 'gacha-hub'
const bodySlot = 'sidebar.right.pane.tab'
const configSlot = 'plugins.row.config'

interface SlotProps {
  [bodySlot]: { t: Translate }
  [configSlot]: PreferencesProps
}

// The subset of the DSH 0.2.3-alpha.2 client registries used by this standalone bundle.
interface ClientContext extends Pick<Context, 'effect'> {
  connection: { rpc: ClientRpc }
  locale: {
    register(namespace: string, dictionaries: Record<string, Record<string, string>>): () => void
    bind(namespace: string): Translate
  }
  sidebarRightTabs: {
    register(definition: {
      id: string
      kind: string
      keepMounted: boolean
      title: () => string
      guide: readonly {
        id: string
        order: number
        title: () => string
        description: () => string
      }[]
    }): () => void
  }
  slots: {
    inject<S extends keyof SlotProps>(name: S, register: () => () => void): () => void
    register<S extends keyof SlotProps>(
      options: { name: S; key: string; locale: string },
      component: ComponentType<SlotProps[S]>,
    ): () => void
  }
}

export const inject = ['connection', 'locale', 'sidebarRightTabs', 'slots']

export function apply(ctx: ClientContext, config?: PanelConfig): void {
  const t = ctx.locale.bind(id)
  const call = connectHub(ctx.connection.rpc)
  const title = () => t('panelTitle')
  ctx.effect(() => mountStyles(), 'gacha-hub: styles')
  ctx.effect(() => ctx.locale.register(id, dictionaries), 'gacha-hub: dictionaries')
  ctx.effect(
    () =>
      ctx.sidebarRightTabs.register({
        id,
        kind,
        keepMounted: true,
        title,
        guide: [{ id: kind, order: 40, title, description: () => t('panelDescription') }],
      }),
    'gacha-hub: right sidebar tab',
  )
  ctx.effect(
    () =>
      ctx.slots.inject(bodySlot, () =>
        ctx.slots.register({ name: bodySlot, key: id, locale: id }, ({ t }) => (
          <Panel t={t} config={config} call={call} />
        )),
      ),
    'gacha-hub: right sidebar body',
  )
  ctx.effect(
    () =>
      ctx.slots.inject(configSlot, () =>
        ctx.slots.register({ name: configSlot, key: `${id}#${kind}`, locale: id }, Preferences),
      ),
    'gacha-hub: preferences',
  )
}
