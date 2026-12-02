/**
 * Gacha Hub design system.
 *
 * UnoCSS `preset-wind4` supplies the utilities; every color, radius and type
 * step is mapped onto a DSH theme token so the panel follows the host palette
 * and light/dark switching without a second stylesheet. Component styling lives
 * in the `gh-*` shortcuts below; the scoped normalize sheet only resets browser
 * defaults inside `.gh-scope`.
 *
 * Hover fills use the preset's `@hover` variant so touch devices never keep a
 * sticky hover state, and `focus-visible:outline-*` rings only add the host
 * ring geometry (color and width come from the DSH focus stylesheet).
 */
import { defineConfig, presetWind4 } from 'unocss'

export default defineConfig({
  presets: [presetWind4({ preflights: { reset: false } })],
  theme: {
    colors: {
      // Surfaces and text from the host alias palette.
      canvas: 'var(--dsw-alias-bg-base)',
      navigation: 'var(--dsw-alias-bg-module-platform)',
      surface: 'var(--dsw-alias-bg-layer-1)',
      raised: 'var(--dsw-alias-bg-layer-2)',
      field: 'var(--dsw-alias-bg-layer-3)',
      ink: 'var(--dsw-alias-label-primary)',
      soft: 'var(--dsw-alias-label-secondary)',
      faint: 'var(--dsw-alias-label-tertiary)',
      line: 'var(--dsw-alias-border-l2)',
      'line-strong': 'var(--dsw-alias-border-l4)',
      hover: 'var(--dsw-alias-interactive-bg-hover)',
      active: 'var(--dsw-alias-interactive-bg-active)',
      idle: 'var(--dsw-alias-state-idle-primary)',
      // Brand and state palette.
      accent: 'var(--dsw-alias-state-business-primary)',
      primary: 'var(--dsw-alias-button-primary-fill)',
      'primary-hover': 'var(--dsw-alias-button-primary-hover)',
      'primary-ink': 'var(--dsw-alias-label-primary-foreground)',
      success: 'var(--dsw-alias-state-success-primary)',
      warn: 'var(--dsw-alias-state-warn-primary)',
      danger: 'var(--dsw-alias-state-error-primary)',
      mask: 'var(--dsw-alias-bg-mask-1)',
      'tooltip-bg': 'var(--dsw-alias-tooltip-bg)',
      'tooltip-ink': 'var(--dsw-alias-tooltip-label)',
      // Per-game tint, bound by the `data-game` scope in base.css.
      tint: 'var(--gh-tint, var(--dsw-alias-state-business-primary))',
    },
    radius: {
      DEFAULT: 'var(--dsw-radius-md)',
      xs: 'var(--dsw-radius-xs)',
      sm: 'var(--dsw-radius-sm)',
      md: 'var(--dsw-radius-md)',
      lg: 'var(--dsw-radius-lg)',
      xl: 'var(--dsw-radius-xl)',
      panel: 'var(--dsw-radius-panel)',
    },
    text: {
      '2xs': { fontSize: '11px', lineHeight: '15px' },
      xs: { fontSize: '11px', lineHeight: '16px' },
      sm: { fontSize: '12px', lineHeight: '18px' },
      base: { fontSize: '13px', lineHeight: '20px' },
      md: { fontSize: '14px', lineHeight: '22px' },
      lg: { fontSize: '16px', lineHeight: '24px' },
      xl: { fontSize: '20px', lineHeight: '26px' },
    },
    shadow: {
      soft: 'var(--dsw-elevation-soft)',
      panel: 'var(--dsw-elevation-panel)',
      prominent: 'var(--dsw-elevation-prominent)',
    },
  },
  shortcuts: {
    /* ---------- layout ---------- */
    'gh-panel':
      'flex h-full w-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-canvas text-base text-ink @container',
    'gh-body':
      'grid min-h-0 min-w-0 flex-1 grid-rows-[auto_minmax(0,1fr)_auto] @[600px]:grid-cols-[144px_minmax(0,1fr)] @[600px]:grid-rows-[minmax(0,1fr)_auto]',
    'gh-nav':
      'flex min-w-0 shrink-0 gap-1 overflow-x-auto border-b border-line bg-navigation p-1.5 scrollbar-none @[600px]:flex-col @[600px]:gap-1.5 @[600px]:overflow-x-hidden @[600px]:overflow-y-auto @[600px]:border-b-0 @[600px]:border-r @[600px]:p-2',
    'gh-nav-footer':
      'flex justify-end border-t border-line bg-navigation p-1.5 @[600px]:col-start-1 @[600px]:row-start-2 @[600px]:border-t-0 @[600px]:border-r @[600px]:p-2',
    'gh-nav-item':
      'inline-flex shrink-0 select-none items-center whitespace-nowrap rounded-lg text-soft transition-colors @hover:bg-hover @hover:text-ink aria-[current=page]:bg-tint/10 aria-[current=page]:text-ink aria-pressed:bg-tint/10 aria-pressed:text-ink active:bg-active focus-visible:outline-2 focus-visible:outline-offset-2 @[600px]:w-full',
    'gh-nav-page':
      'h-12 gap-1.5 px-2 text-sm font-semibold @[600px]:h-[52px] @[600px]:gap-2 @[600px]:px-2.5 @[600px]:text-base',
    'gh-nav-log': 'h-10 gap-2 px-2.5 text-sm font-medium',
    'gh-nav-icon':
      'grid size-8 shrink-0 place-items-center rounded-md bg-tint/10 bg-cover bg-center text-tint',
    'gh-main':
      'flex min-h-0 min-w-0 flex-col bg-canvas @container @[600px]:col-start-2 @[600px]:row-start-1 @[600px]:row-span-2',
    'gh-header':
      'flex min-h-16 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-b-solid border-line px-2.5 py-2 @[420px]:flex-nowrap @[600px]:px-4',
    'gh-scroll': 'min-h-0 flex-1 overflow-y-auto overscroll-contain',
    'gh-layout': 'mx-auto w-full max-w-[880px] p-2.5 @[600px]:p-4',
    'gh-page': 'grid min-w-0 content-start gap-2.5',

    /* ---------- header identity ---------- */
    'gh-header-selector': 'w-full min-w-0 @[420px]:w-auto @[420px]:max-w-[16rem] @[420px]:flex-1',
    'gh-user-controls': 'flex items-center gap-1.5',
    'gh-player':
      'inline-flex h-12 min-w-0 flex-1 select-none items-center gap-2 rounded-md border border-solid border-line px-2.5 text-base font-medium text-ink transition-colors @hover:bg-hover data-[state=open]:bg-hover disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2',
    'gh-user-manage':
      'shrink-0 border border-solid border-line data-[state=open]:bg-hover data-[state=open]:text-ink',
    'gh-account-identity': 'flex min-w-0 items-center gap-2',
    'gh-selector-avatar':
      'grid size-8 shrink-0 place-items-center overflow-hidden rounded-full bg-tint/10 text-tint',
    'gh-actions': 'ml-auto flex max-w-full shrink-0 flex-wrap items-center justify-end gap-0.5',
    'gh-tool-split':
      'inline-flex shrink-0 items-stretch rounded-md border border-solid border-line',
    'gh-tool':
      'inline-flex size-8 shrink-0 select-none items-center justify-center gap-1.5 rounded-md text-sm font-medium text-soft transition-colors @hover:bg-hover @hover:text-ink disabled:pointer-events-none disabled:opacity-40 data-[state=open]:bg-hover data-[state=open]:text-ink data-[split=true]:rounded-r-none active:bg-active focus-visible:outline-2 focus-visible:outline-offset-2 @[840px]:w-auto @[840px]:px-2',
    'gh-tool-menu':
      'inline-flex w-5 shrink-0 select-none items-center justify-center rounded-r-md border-l border-l-solid border-line text-soft transition-colors @hover:bg-hover @hover:text-ink data-[state=open]:bg-hover data-[state=open]:text-ink active:bg-active disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2',
    'gh-tool-label': 'hidden whitespace-nowrap @[840px]:inline',
    'gh-tool-inflight': 'bg-accent/10 text-accent',
    'gh-dot': 'size-1.5 shrink-0 rounded-full bg-tint',

    /* ---------- buttons ---------- */
    'gh-btn':
      'inline-flex h-8 shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-transparent px-3 text-sm font-medium text-ink transition-colors disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2',
    'gh-btn-primary':
      'gh-btn bg-primary text-primary-ink @hover:bg-primary-hover active:bg-primary-hover',
    'gh-btn-secondary': 'gh-btn border-line bg-surface @hover:bg-hover active:bg-active',
    'gh-btn-ghost': 'gh-btn text-soft @hover:bg-hover @hover:text-ink active:bg-active',
    'gh-btn-danger': 'gh-btn text-danger @hover:bg-danger/10 active:bg-danger/15',
    'gh-icon-btn':
      'inline-flex size-7 shrink-0 select-none items-center justify-center rounded-md text-soft transition-colors @hover:bg-hover @hover:text-ink disabled:pointer-events-none disabled:opacity-40 data-[state=open]:bg-hover data-[state=open]:text-ink active:bg-active focus-visible:outline-2 focus-visible:outline-offset-2',
    'gh-link':
      'inline-flex shrink-0 items-center gap-1 rounded-sm text-sm font-medium text-accent underline underline-offset-2 @hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2',

    /* ---------- fields ---------- */
    'gh-field': 'grid min-w-0 gap-1.5',
    'gh-label': 'text-sm font-medium text-soft',
    'gh-input':
      'h-8 w-full min-w-0 rounded-md border border-line bg-field px-2.5 text-base text-ink transition-colors placeholder:text-faint focus:border-accent focus-visible:outline-none disabled:opacity-50',
    'gh-checkbox':
      'grid size-4 shrink-0 place-items-center rounded-xs border-[0.5px] border-line-strong bg-field text-primary-ink transition-colors data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=indeterminate]:border-primary data-[state=indeterminate]:bg-primary focus-visible:outline-2 focus-visible:outline-offset-2',

    /* ---------- cards and data ---------- */
    'gh-card': 'rounded-lg border-[0.5px] border-line-strong bg-surface p-3',
    'gh-card-title': 'text-base font-semibold text-ink',
    'gh-muted': 'text-sm text-soft',
    'gh-note': 'rounded-md bg-hover px-2.5 py-2 text-sm text-soft',
    'gh-metrics': 'grid grid-cols-[repeat(3,minmax(0,1fr))] gap-2',
    'gh-metric':
      'flex min-w-0 flex-col rounded-lg border-[0.5px] border-line-strong bg-surface px-2.5 py-2',
    'gh-metric-label': 'min-h-[2.4em] text-xs leading-tight text-soft',
    'gh-metric-value':
      'mt-0.5 text-[clamp(20px,5.2cqi,26px)] font-semibold leading-none tracking-tight tabular-nums break-words',
    'gh-metric-hint': 'mt-1 text-2xs font-normal text-faint',
    'gh-bars': 'grid gap-2.5',
    'gh-bar-head': 'flex items-baseline justify-between gap-2 text-sm',
    'gh-track': 'mt-1 flex h-1.5 overflow-hidden rounded-full bg-tint/15',
    'gh-track-fill': 'h-full rounded-full bg-tint',
    'gh-months':
      'mt-2.5 grid grid-cols-[repeat(3,minmax(0,1fr))] @[450px]:grid-cols-[repeat(6,minmax(0,1fr))] items-end gap-1.5',
    'gh-month': 'grid justify-items-center gap-1 text-2xs text-soft',
    'gh-column': 'flex h-12 w-8 max-w-[62%] flex-col-reverse overflow-hidden rounded bg-idle/20',
    'gh-legend': 'mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-2xs text-soft',
    'gh-legend-item': 'inline-flex items-center gap-1.5',
    'gh-resource-row': 'flex items-baseline justify-between gap-2.5 text-sm',
    'gh-history': 'mt-2 grid divide-y divide-line',
    'gh-history-row': 'grid grid-cols-[minmax(0,1fr)_auto] gap-2.5 py-2.5',
    'gh-history-main': 'grid min-w-0 content-start gap-0.5 break-words',
    'gh-history-side': 'grid content-start justify-items-end gap-1',
    'gh-rarity':
      'inline-flex items-center rounded-full bg-hover px-1.5 py-0.5 text-2xs font-medium text-soft data-[rarity="4"]:bg-accent/15 data-[rarity="4"]:text-ink data-[rarity="5"]:bg-warn/20 data-[rarity="5"]:text-ink',
    'gh-empty':
      'grid justify-items-center gap-3 rounded-lg border-[0.5px] border-line-strong bg-surface px-4 py-8 text-center',
    'gh-empty-icon': 'grid size-10 place-items-center rounded-full bg-tint/10 text-tint',
    'gh-empty-title': 'text-md font-semibold',

    /* ---------- filters and status ---------- */
    'gh-filter-row': 'flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5',
    'gh-filter-label': 'shrink-0 text-xs font-medium text-faint',
    'gh-filters': 'flex min-w-0 flex-wrap gap-1.5',
    'gh-chip':
      'inline-flex h-6 shrink-0 select-none items-center gap-1.5 rounded-full border-[0.5px] border-line-strong px-2.5 text-sm font-medium text-soft transition-colors @hover:bg-hover @hover:text-ink aria-pressed:border-tint/40 aria-pressed:bg-tint/10 aria-pressed:text-ink active:bg-active focus-visible:outline-2 focus-visible:outline-offset-2',
    'gh-status':
      'flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm data-[tone="info"]:bg-accent/10 data-[tone="success"]:bg-success/10 data-[tone="error"]:bg-danger/10',
    'gh-status-dot': 'size-1.5 shrink-0 rounded-full bg-soft',

    /* ---------- diagnostics ---------- */
    'gh-log-list': 'divide-y divide-line rounded-lg border-[0.5px] border-line-strong bg-surface',
    'gh-log-entry': 'grid min-w-0 gap-1 px-2.5 py-2',
    'gh-log-meta': 'flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-xs text-soft',
    'gh-log-outcome':
      'font-medium data-[outcome=error]:text-danger data-[outcome=success]:text-success',
    'gh-log-json': 'gh-input h-auto resize-y py-2 font-mono text-xs',

    /* ---------- portaled menus, selects, dialogs, tooltips ---------- */
    'gh-popover': 'z-[1100] rounded-lg bg-raised text-base text-ink shadow-prominent',
    'gh-menu': 'gh-popover max-h-[min(24rem,calc(100dvh-6rem))] min-w-[9rem] overflow-y-auto p-1',
    'gh-menu-item':
      'relative flex h-8 cursor-pointer select-none items-center gap-2 rounded-md px-2 text-base text-ink outline-none data-[highlighted]:bg-hover data-[disabled]:pointer-events-none data-[disabled]:opacity-40',
    'gh-menu-label': 'px-2 pb-1 pt-1.5 text-2xs font-medium text-faint',
    'gh-menu-indicator': 'ml-auto size-3.5 text-accent',
    'gh-select-trigger':
      'flex w-full min-w-0 select-none items-center justify-between gap-2 rounded-md border border-line bg-field text-left text-base text-ink transition-colors @hover:bg-hover focus:border-accent focus-visible:outline-none disabled:opacity-50 aria-busy:opacity-50 data-[placeholder]:text-faint',
    'gh-select-content':
      'gh-popover max-h-64 min-w-[var(--radix-select-trigger-width)] overflow-hidden p-1',
    'gh-select-content-detailed': 'max-w-[var(--radix-select-content-available-width)]',
    'gh-select-item':
      'relative flex cursor-pointer select-none items-center rounded-md pl-7 pr-2 text-base text-ink outline-none data-[highlighted]:bg-hover data-[disabled]:pointer-events-none data-[disabled]:opacity-40',
    'gh-select-indicator': 'absolute left-2 grid size-3.5 place-items-center text-accent',
    'gh-overlay': 'fixed inset-0 z-[1000] bg-mask',
    'gh-dialog':
      'fixed left-1/2 top-1/2 z-[1000] flex max-h-[calc(100dvh-32px)] w-[min(480px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-panel bg-raised shadow-prominent outline-none',
    'gh-dialog-head': 'flex shrink-0 items-center justify-between gap-2 px-5 pb-3 pt-5',
    'gh-dialog-title': 'text-lg font-medium text-ink',
    'gh-dialog-body': 'min-h-0 overflow-y-auto overscroll-contain px-5 pb-5',
    'gh-dialog-stack': 'grid gap-3',
    'gh-tooltip':
      'z-[1200] select-none rounded-sm bg-tooltip-bg px-2 py-1 text-base text-tooltip-ink',

    /* ---------- dialogs content ---------- */
    'gh-refresh-progress': 'gh-card grid min-w-0 gap-2',
    'gh-refresh-progress-meta':
      'flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm',
    'gh-refresh-progress-track':
      'flex h-1.5 gap-1 overflow-hidden rounded-full data-[state=indeterminate]:bg-line-strong',
    'gh-refresh-progress-segment':
      'min-w-0 flex-1 rounded-full bg-line-strong data-[state=complete]:bg-tint data-[state=active]:bg-tint/40 motion-safe:data-[state=active]:animate-pulse',
    'gh-refresh-progress-pulse': 'block w-1/3 rounded-full bg-tint/60 motion-safe:animate-pulse',
    'gh-transfer-list': 'grid gap-2',
    'gh-choice':
      'flex min-w-0 items-start gap-2.5 rounded-md border-[0.5px] border-line-strong bg-surface p-2.5 text-sm transition-colors @hover:bg-hover data-[state=on]:border-accent/40 data-[state=on]:bg-accent/5',
    'gh-choice-text': 'grid min-w-0 gap-0.5',
    'gh-account-list': 'grid gap-4 @container',
    'gh-account-group': 'grid gap-2',
    'gh-account-game': 'flex items-center gap-2 text-md font-semibold text-ink',
    'gh-account-rows': 'grid gap-2',
    'gh-account-card':
      'gh-card grid min-h-16 min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 p-2.5 @[350px]:gap-3',
    'gh-account-avatar':
      'grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-tint/10 text-tint @[350px]:size-10',
    'gh-account-name': 'flex min-w-0 items-center gap-0.5 text-base font-semibold text-ink',
    'gh-account-editor':
      'grid min-w-0 grid-cols-[auto_1fr] items-center gap-1 @[350px]:grid-cols-[minmax(0,1fr)_auto_auto]',
    'gh-account-save': 'px-2',
    'gh-account-actions':
      'flex shrink-0 flex-col items-end gap-0.5 @[350px]:flex-row @[350px]:items-center',
    'gh-account-credential':
      'inline-flex min-h-7 max-w-[5.75rem] items-center justify-center gap-1 rounded-full bg-hover px-1.5 text-center text-xs font-medium leading-tight text-soft transition-colors @hover:bg-active focus-visible:outline-2 focus-visible:outline-offset-2 aria-disabled:cursor-default data-[state=valid]:bg-success/10 data-[state=valid]:text-success data-[state=expired]:bg-danger/10 data-[state=expired]:text-danger data-[state=error]:text-danger data-[state=checking]:animate-pulse motion-reduce:animate-none @[350px]:max-w-none @[350px]:whitespace-nowrap',
    'gh-account-reauth':
      'inline-flex min-h-7 items-center justify-center gap-0.5 rounded-md px-1.5 text-center text-xs font-medium leading-tight text-accent transition-colors @hover:bg-hover data-[state=open]:bg-active disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 @[350px]:whitespace-nowrap',
    'gh-account-delete': '@hover:bg-danger/10 @hover:text-danger',
    'gh-account-confirm': 'col-span-full grid gap-1.5 border-t border-line pt-2.5 text-sm',
    'gh-account-add':
      'flex min-h-16 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-line-strong px-3 text-sm font-medium text-soft transition-colors @hover:border-accent @hover:bg-hover @hover:text-ink data-[state=open]:border-accent data-[state=open]:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2',
    'gh-toolbar': 'flex flex-wrap gap-1.5',

    /* ---------- user management ---------- */
    'gh-user-manager': 'grid min-w-0 gap-3 @container',
    'gh-user-section': 'gh-card grid min-w-0 gap-2.5',
    'gh-user-header': 'flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1',
    'gh-user-rows': 'divide-y divide-line rounded-md border border-line',
    'gh-user-row': 'grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-2.5 py-2',
    'gh-user-avatar':
      'grid size-8 shrink-0 place-items-center rounded-full bg-accent/10 text-accent',
    'gh-user-editor': 'col-span-full grid gap-1.5 rounded-md bg-hover p-2 text-sm',
    'gh-user-form': 'grid min-w-0 gap-2',
    'gh-user-error':
      'sticky top-0 z-1 rounded-md border border-danger/30 bg-raised p-2 text-sm text-danger',
    'gh-user-game': 'flex items-center gap-1.5 text-sm font-medium text-soft',
    'gh-user-account-row':
      'grid min-w-0 gap-2.5 px-2.5 py-2 @[320px]:grid-cols-[minmax(0,1fr)_minmax(0,9rem)] @[320px]:items-center',
    'gh-user-ownership': 'grid min-w-0 gap-0.5',
  },
})
