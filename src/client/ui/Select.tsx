import * as SelectPrimitive from '@radix-ui/react-select'
import { useId, type ReactNode } from 'react'
import { CheckIcon, ChevronDownIcon } from '../icons.js'
import { cn } from './class-names.js'
import { keepPopupUntilBackdropClick, PopupBackdrop, usePopup } from './Popup.js'

export interface SelectOption<T extends string> {
  value: T
  label: string
  disabled?: boolean
  content?: ReactNode
}

/**
 * Flat rounded single-choice select built on the Radix listbox so the menu
 * surface, keyboard typeahead and focus management match the host UI instead of
 * the browser's native popup. An unknown value renders the placeholder.
 */
export function Select<T extends string>({
  label,
  ariaLabel,
  value,
  options,
  onChange,
  placeholder,
  disabled = false,
  pending = false,
  className,
  detailed = false,
  game,
}: {
  label?: string
  ariaLabel?: string
  value: T | undefined
  options: readonly SelectOption<T>[]
  onChange: (value: T) => void
  placeholder?: string
  disabled?: boolean
  /** Temporarily block selection while keeping the trigger available for focus restoration. */
  pending?: boolean
  className?: string
  detailed?: boolean
  game?: string
}) {
  const labelId = useId()
  const popup = usePopup(!disabled && !pending)
  const selected = options.find((option) => option.value === value)
  return (
    <div className={cn('gh-field', className)}>
      {label !== undefined && (
        <span id={labelId} className="gh-label">
          {label}
        </span>
      )}
      <SelectPrimitive.Root
        value={selected?.value ?? ''}
        disabled={disabled}
        {...popup}
        onValueChange={(next) => {
          const option = options.find((entry) => entry.value === next)
          if (option && !pending) onChange(option.value)
        }}
      >
        <SelectPrimitive.Trigger
          aria-labelledby={label === undefined ? undefined : labelId}
          aria-label={ariaLabel}
          aria-disabled={pending || undefined}
          aria-busy={pending || undefined}
          className={cn('gh-select-trigger', detailed ? 'h-12 rounded-lg px-2' : 'h-8 px-2.5')}
        >
          <span className="min-w-0 flex-1 truncate">
            <SelectPrimitive.Value placeholder={placeholder}>
              {selected?.content ?? selected?.label}
            </SelectPrimitive.Value>
          </span>
          <ChevronDownIcon className="size-3.5 shrink-0 text-faint" />
        </SelectPrimitive.Trigger>
        {popup.open && (
          <SelectPrimitive.Portal>
            <PopupBackdrop onClose={() => popup.onOpenChange(false)} />
          </SelectPrimitive.Portal>
        )}
        <SelectPrimitive.Portal>
          <SelectPrimitive.Content
            position="popper"
            sideOffset={4}
            collisionPadding={8}
            className={cn('gh-scope gh-select-content', detailed && 'gh-select-content-detailed')}
            data-game={game}
            onPointerDownOutside={keepPopupUntilBackdropClick}
          >
            <SelectPrimitive.Viewport>
              {options.map((option) => (
                <SelectPrimitive.Item
                  key={option.value}
                  value={option.value}
                  textValue={option.label}
                  disabled={option.disabled}
                  className={cn('gh-select-item', detailed ? 'h-12' : 'h-8')}
                >
                  <SelectPrimitive.ItemIndicator className="gh-select-indicator">
                    <CheckIcon className="size-3.5" />
                  </SelectPrimitive.ItemIndicator>
                  <SelectPrimitive.ItemText asChild>
                    <span className="min-w-0 truncate">{option.content ?? option.label}</span>
                  </SelectPrimitive.ItemText>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.Viewport>
          </SelectPrimitive.Content>
        </SelectPrimitive.Portal>
      </SelectPrimitive.Root>
    </div>
  )
}
