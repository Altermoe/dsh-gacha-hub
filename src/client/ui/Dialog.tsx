import * as DialogPrimitive from '@radix-ui/react-dialog'
import { useEffect, useRef, type ReactNode } from 'react'
import { CloseIcon } from '../icons.js'
import { IconButton } from './Button.js'
import { cn } from './class-names.js'

/**
 * Flat rounded modal card on a dimmed mask.
 *
 * Radix owns the portaled layer, focus trap and Escape dismissal; the panel
 * repeats `gh-scope` on the portal so the scoped normalize sheet applies
 * outside the sidebar too. `focusKey` moves focus back to the first control
 * after a multi-step panel replaces its body.
 */
export function Dialog({
  open,
  title,
  closeLabel,
  onClose,
  onEscape,
  focusKey,
  children,
}: {
  open: boolean
  title: string
  closeLabel: string
  onClose: () => void
  onEscape?: (() => void) | undefined
  focusKey?: string | undefined
  children: ReactNode
}) {
  const content = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)

  function focusFirstControl(): boolean {
    const target = body.current?.querySelector<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), a[href], [tabindex="0"]',
    )
    if (target === undefined || target === null) return false
    target.focus()
    return true
  }

  useEffect(() => {
    if (!open || focusKey === undefined) return
    focusFirstControl()
  }, [focusKey, open])

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="gh-scope gh-overlay" />
        <DialogPrimitive.Content
          ref={content}
          aria-describedby={undefined}
          // Radix marks the rest of the page inert instead of setting
          // aria-modal; DSH's shortcut layer keys foreground ownership on
          // `[role="dialog"][aria-modal="true"]`, so state it explicitly.
          aria-modal="true"
          className={cn('gh-scope', 'gh-dialog')}
          onOpenAutoFocus={(event) => {
            // Focus the first panel control rather than the header close
            // button, matching the host action dialogs.
            event.preventDefault()
            if (!focusFirstControl()) content.current?.focus()
          }}
          onEscapeKeyDown={(event) => {
            if (onEscape === undefined) return
            event.preventDefault()
            onEscape()
          }}
        >
          <header className="gh-dialog-head">
            <DialogPrimitive.Title className="gh-dialog-title">{title}</DialogPrimitive.Title>
            <DialogPrimitive.Close asChild>
              <IconButton label={closeLabel} icon={<CloseIcon className="size-4" />} />
            </DialogPrimitive.Close>
          </header>
          <div ref={body} className="gh-dialog-body">
            {children}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
