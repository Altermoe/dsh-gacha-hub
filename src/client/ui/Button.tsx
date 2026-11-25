import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { cn } from './class-names.js'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'

const variantClass: Record<Variant, string> = {
  primary: 'gh-btn-primary',
  secondary: 'gh-btn-secondary',
  ghost: 'gh-btn-ghost',
  danger: 'gh-btn-danger',
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
}

/** Token-styled flat button; forwards its ref for Radix triggers. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', className, children, type = 'button', ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} className={cn(variantClass[variant], className)} {...rest}>
      {children}
    </button>
  )
})

export interface IconButtonProps extends Omit<ButtonProps, 'variant' | 'children'> {
  label: string
  icon: ReactNode
}

/** Square ghost icon button; the label is its accessible name and tooltip text. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, icon, className, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cn('gh-icon-btn', className)}
      {...rest}
    >
      {icon}
    </button>
  )
})
