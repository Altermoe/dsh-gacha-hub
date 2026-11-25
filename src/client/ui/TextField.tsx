import { useId } from 'react'
import { cn } from './class-names.js'

export interface TextFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
  type?: 'text' | 'number' | 'url'
  placeholder?: string
  maxLength?: number
  min?: number
  max?: number
  step?: number
  required?: boolean
  disabled?: boolean
  autoComplete?: string
  spellCheck?: boolean
  onBlur?: () => void
  error?: string | undefined
  className?: string
}

/** Labeled text input; the visible label is the control's accessible name. */
export function TextField({
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
  maxLength,
  min,
  max,
  step,
  required = false,
  disabled = false,
  autoComplete,
  spellCheck,
  onBlur,
  error,
  className,
}: TextFieldProps) {
  const id = useId()
  return (
    <label className={cn('gh-field', className)} htmlFor={id}>
      <span className="gh-label">{label}</span>
      <input
        id={id}
        className="gh-input"
        type={type}
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        min={min}
        max={max}
        step={step}
        required={required}
        disabled={disabled}
        autoComplete={autoComplete}
        spellCheck={spellCheck}
        onChange={(event) => onChange(event.currentTarget.value)}
        onBlur={onBlur}
        aria-invalid={error === undefined ? undefined : true}
      />
      {error !== undefined && <span className="text-xs text-danger">{error}</span>}
    </label>
  )
}
