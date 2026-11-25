import * as CheckboxPrimitive from '@radix-ui/react-checkbox'
import { CheckIcon } from '../icons.js'
import { cn } from './class-names.js'

/** Radix checkbox control only; the caller owns the visible label row. */
export function Checkbox({
  checked,
  onChange,
  disabled = false,
  className,
  'aria-describedby': describedBy,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  disabled?: boolean
  className?: string
  'aria-describedby'?: string | undefined
}) {
  return (
    <CheckboxPrimitive.Root
      checked={checked}
      disabled={disabled}
      aria-describedby={describedBy}
      onCheckedChange={(state) => onChange(state === true)}
      className={cn('gh-checkbox', className)}
    >
      <CheckboxPrimitive.Indicator>
        <CheckIcon className="size-3" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}
