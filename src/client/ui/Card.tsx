import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from './class-names.js'

export interface CardProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  title?: ReactNode
  children: ReactNode
}

/** Flat rounded content card with an optional section heading. */
export function Card({ title, children, className, ...rest }: CardProps) {
  return (
    <section className={cn('gh-card grid content-start gap-2', className)} {...rest}>
      {title !== undefined && <h2 className="gh-card-title">{title}</h2>}
      {children}
    </section>
  )
}
