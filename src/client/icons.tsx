// Inline 16px stroke icons for the compact header and navigation.
// They inherit the host color and never carry their own palette. Callers pass
// utility classes (for example `size-4`) to scale a glyph without a stylesheet.

import type { ReactNode } from 'react'

function Svg({ children, className }: { children: ReactNode; className?: string | undefined }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {children}
    </svg>
  )
}

export function PlayerIcon({ className }: { className?: string | undefined }) {
  return (
    <Svg className={className}>
      <circle cx="8" cy="5.6" r="2.7" />
      <path d="M2.8 13.2c.5-2.2 2.6-3.6 5.2-3.6s4.7 1.4 5.2 3.6" />
    </Svg>
  )
}

export function SettingsIcon({ className }: { className?: string | undefined }) {
  return (
    <Svg className={className}>
      <path d="M2.5 5h3m3.5 0h4.5M2.5 11h5m3.5 0h2.5" />
      <circle cx="7.25" cy="5" r="1.75" />
      <circle cx="9.25" cy="11" r="1.75" />
    </Svg>
  )
}

export function IncrementalRefreshIcon({ className }: { className?: string | undefined }) {
  return (
    <Svg className={className}>
      <path d="M12.6 6.4a5 5 0 1 0-6.1 6.1" />
      <path d="M12.6 3.4v3h-3M11.5 9.5v4M9.5 11.5h4" />
    </Svg>
  )
}

export function FullRefreshIcon({ className }: { className?: string | undefined }) {
  return (
    <Svg className={className}>
      <path d="M13 6.2A5.3 5.3 0 0 0 3.7 5.1L2.6 6.3" />
      <path d="M2.6 3.2v3.1h3.1" />
      <path d="M3 9.8a5.3 5.3 0 0 0 9.3 1.1l1.1-1.2" />
      <path d="M13.4 12.8v-3.1h-3.1" />
    </Svg>
  )
}

export function ImportIcon({ className }: { className?: string | undefined }) {
  return (
    <Svg className={className}>
      <path d="M8 2.6v6.6" />
      <path d="m5.2 6.5 2.8 2.8 2.8-2.8" />
      <path d="M2.7 10.7v1.6c0 .6.5 1.1 1.1 1.1h8.4c.6 0 1.1-.5 1.1-1.1v-1.6" />
    </Svg>
  )
}

export function ExportIcon({ className }: { className?: string | undefined }) {
  return (
    <Svg className={className}>
      <path d="M8 9.4V2.8" />
      <path d="M5.2 5.5 8 2.7l2.8 2.8" />
      <path d="M2.7 10.7v1.6c0 .6.5 1.1 1.1 1.1h8.4c.6 0 1.1-.5 1.1-1.1v-1.6" />
    </Svg>
  )
}

export function AccountsIcon({ className }: { className?: string | undefined }) {
  return (
    <Svg className={className}>
      <circle cx="6" cy="5.7" r="2.4" />
      <path d="M1.9 13.1c.4-2 2-3.3 4.1-3.3s3.7 1.3 4.1 3.3" />
      <path d="M10.3 3.5a2.1 2.1 0 0 1 0 4.1" />
      <path d="M11.6 9.9c1.4.4 2.3 1.6 2.5 3.2" />
    </Svg>
  )
}

export function OverviewIcon({ className }: { className?: string | undefined }) {
  return (
    <Svg className={className}>
      <rect x="2.4" y="2.4" width="4.6" height="4.6" rx="1.2" />
      <rect x="9" y="2.4" width="4.6" height="4.6" rx="1.2" />
      <rect x="2.4" y="9" width="4.6" height="4.6" rx="1.2" />
      <rect x="9" y="9" width="4.6" height="4.6" rx="1.2" />
    </Svg>
  )
}

export function LogIcon({ className }: { className?: string | undefined }) {
  return (
    <Svg className={className}>
      <rect x="3" y="2.2" width="10" height="11.6" rx="1.5" />
      <path d="M5.7 5.3h4.6M5.7 8h4.6m-4.6 2.7h2.6" />
    </Svg>
  )
}

export function ChevronDownIcon({ className }: { className?: string | undefined }) {
  return (
    <Svg className={className}>
      <path d="m4.2 6.2 3.8 3.8 3.8-3.8" />
    </Svg>
  )
}

export function CheckIcon({ className }: { className?: string | undefined }) {
  return (
    <Svg className={className}>
      <path d="m3.2 8.3 3.1 3.1 6.5-6.8" />
    </Svg>
  )
}

export function CloseIcon({ className }: { className?: string | undefined }) {
  return (
    <Svg className={className}>
      <path d="m4 4 8 8M12 4l-8 8" />
    </Svg>
  )
}

export function PlusIcon() {
  return (
    <Svg>
      <path d="M8 3.5v9m-4.5-4.5h9" />
    </Svg>
  )
}

export function EditIcon({ className }: { className?: string | undefined }) {
  return (
    <Svg className={className}>
      <path d="m10.7 3.2 2.1 2.1M3 13l.6-3.2 7.2-7.2a1.5 1.5 0 0 1 2.1 2.1l-7.2 7.2L3 13Z" />
    </Svg>
  )
}

export function TrashIcon({ className }: { className?: string | undefined }) {
  return (
    <Svg className={className}>
      <path d="M2.8 4.4h10.4M6 4.4V2.8h4v1.6m2 0-.6 8.8H4.6L4 4.4m2.6 2.5v3.7m2.8-3.7v3.7" />
    </Svg>
  )
}
