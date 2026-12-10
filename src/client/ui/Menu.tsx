import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import type { ReactElement, ReactNode } from 'react'
import { CheckIcon } from '../icons.js'
import { cn } from './class-names.js'
import { keepPopupUntilBackdropClick, PopupBackdrop, usePopup } from './Popup.js'

/** Anchored flat menu; `trigger` receives the Radix open-state data attribute. */
export function Menu({
  trigger,
  children,
  align = 'start',
  className,
  onCloseAutoFocus,
}: {
  trigger: ReactElement
  children: ReactNode
  align?: 'start' | 'center' | 'end'
  className?: string
  onCloseAutoFocus?: (event: Event) => void
}) {
  const popup = usePopup()
  return (
    <DropdownMenu.Root {...popup}>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      {popup.open && (
        <DropdownMenu.Portal>
          <PopupBackdrop onClose={() => popup.onOpenChange(false)} />
        </DropdownMenu.Portal>
      )}
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={align}
          sideOffset={6}
          collisionPadding={8}
          className={cn('gh-scope gh-menu', className)}
          onPointerDownOutside={keepPopupUntilBackdropClick}
          onCloseAutoFocus={onCloseAutoFocus}
        >
          {children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <DropdownMenu.Label className="gh-menu-label">{children}</DropdownMenu.Label>
}

export function MenuItem({
  children,
  disabled = false,
  onSelect,
}: {
  children: ReactNode
  disabled?: boolean
  onSelect?: () => void
}) {
  return (
    <DropdownMenu.Item className="gh-menu-item" disabled={disabled} onSelect={onSelect}>
      {children}
    </DropdownMenu.Item>
  )
}

export function MenuRadioGroup({
  value,
  onChange,
  children,
}: {
  value: string
  onChange: (value: string) => void
  children: ReactNode
}) {
  return (
    <DropdownMenu.RadioGroup value={value} onValueChange={onChange}>
      {children}
    </DropdownMenu.RadioGroup>
  )
}

/** Single-choice row; the current value keeps a check mark on the trailing edge. */
export function MenuRadioItem({ value, children }: { value: string; children: ReactNode }) {
  return (
    <DropdownMenu.RadioItem value={value} className="gh-menu-item">
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <DropdownMenu.ItemIndicator className="gh-menu-indicator">
        <CheckIcon className="size-3.5" />
      </DropdownMenu.ItemIndicator>
    </DropdownMenu.RadioItem>
  )
}
