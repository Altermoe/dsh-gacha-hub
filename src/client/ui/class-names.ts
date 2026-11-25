/** Join conditional class names without pulling in a utility dependency. */
export type ClassName = string | false | null | undefined

export function cn(...values: readonly ClassName[]): string {
  return values.filter(Boolean).join(' ')
}
