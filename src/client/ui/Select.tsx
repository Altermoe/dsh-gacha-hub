import * as SelectPrimitive from '@radix-ui/react-select'
import { useId } from 'react'
import { CheckIcon, ChevronDownIcon } from '../icons.js'
import { cn } from './class-names.js'

export interface SelectOption<T extends string> {
  value: T
  label: string
  disabled?: boolean
}

/**
 * Flat rounded single-choice select built on the Radix listbox so the menu
 * surface, keyboard typeahead and focus management match the host UI instead of
 * the browser's native popup. An unknown value renders the placeholder.
 */
export function Select<T extends string>({
  label,
  value,
  options,
  onChange,
  placeholder,
  disabled = false,
  className,
}: {
  label?: string
  value: T | undefined
  options: readonly SelectOption<T>[]
  onChange: (value: T) => void
  placeholder?: string
  disabled?: boolean
  className?: string
}) {
  const labelId = useId()
  return (
    <div className={cn('gh-field', className)}>
      {label !== undefined && (
        <span id={labelId} className="gh-label">
          {label}
        </span>
      )}
      <SelectPrimitive.Root
        value={value ?? ''}
        disabled={disabled}
        onValueChange={(next) => {
          const option = options.find((entry) => entry.value === next)
          if (option) onChange(option.value)
        }}
      >
        <SelectPrimitive.Trigger
          aria-labelledby={label === undefined ? undefined : labelId}
          className="gh-select-trigger"
        >
          <SelectPrimitive.Value placeholder={placeholder} className="min-w-0 flex-1 truncate" />
          <ChevronDownIcon className="size-3.5 shrink-0 text-faint" />
        </SelectPrimitive.Trigger>
        <SelectPrimitive.Portal>
          <SelectPrimitive.Content
            position="popper"
            sideOffset={4}
            collisionPadding={8}
            className="gh-scope gh-select-content"
          >
            <SelectPrimitive.Viewport>
              {options.map((option) => (
                <SelectPrimitive.Item
                  key={option.value}
                  value={option.value}
                  disabled={option.disabled}
                  className="gh-select-item"
                >
                  <SelectPrimitive.ItemIndicator className="gh-select-indicator">
                    <CheckIcon className="size-3.5" />
                  </SelectPrimitive.ItemIndicator>
                  <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.Viewport>
          </SelectPrimitive.Content>
        </SelectPrimitive.Portal>
      </SelectPrimitive.Root>
    </div>
  )
}
