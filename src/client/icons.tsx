// Inline 16px stroke icons for the compact header and navigation.
// They inherit the host color and never carry their own palette.

import type { ReactNode } from 'react'

function Svg({ children }: { children: ReactNode }) {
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
    >
      {children}
    </svg>
  )
}

export function PlayerIcon() {
  return (
    <Svg>
      <circle cx="8" cy="5.6" r="2.7" />
      <path d="M2.8 13.2c.5-2.2 2.6-3.6 5.2-3.6s4.7 1.4 5.2 3.6" />
    </Svg>
  )
}

export function SyncIcon() {
  return (
    <Svg>
      <path d="M13 6.2A5.3 5.3 0 0 0 3.7 5.1L2.6 6.3" />
      <path d="M2.6 3.2v3.1h3.1" />
      <path d="M3 9.8a5.3 5.3 0 0 0 9.3 1.1l1.1-1.2" />
      <path d="M13.4 12.8v-3.1h-3.1" />
    </Svg>
  )
}

export function ImportIcon() {
  return (
    <Svg>
      <path d="M8 2.6v6.6" />
      <path d="m5.2 6.5 2.8 2.8 2.8-2.8" />
      <path d="M2.7 10.7v1.6c0 .6.5 1.1 1.1 1.1h8.4c.6 0 1.1-.5 1.1-1.1v-1.6" />
    </Svg>
  )
}

export function ExportIcon() {
  return (
    <Svg>
      <path d="M8 9.4V2.8" />
      <path d="M5.2 5.5 8 2.7l2.8 2.8" />
      <path d="M2.7 10.7v1.6c0 .6.5 1.1 1.1 1.1h8.4c.6 0 1.1-.5 1.1-1.1v-1.6" />
    </Svg>
  )
}

export function AccountsIcon() {
  return (
    <Svg>
      <circle cx="6" cy="5.7" r="2.4" />
      <path d="M1.9 13.1c.4-2 2-3.3 4.1-3.3s3.7 1.3 4.1 3.3" />
      <path d="M10.3 3.5a2.1 2.1 0 0 1 0 4.1" />
      <path d="M11.6 9.9c1.4.4 2.3 1.6 2.5 3.2" />
    </Svg>
  )
}

export function OverviewIcon() {
  return (
    <Svg>
      <rect x="2.4" y="2.4" width="4.6" height="4.6" rx="1.2" />
      <rect x="9" y="2.4" width="4.6" height="4.6" rx="1.2" />
      <rect x="2.4" y="9" width="4.6" height="4.6" rx="1.2" />
      <rect x="9" y="9" width="4.6" height="4.6" rx="1.2" />
    </Svg>
  )
}
