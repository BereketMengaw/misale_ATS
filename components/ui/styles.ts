/**
 * The class strings every control in the dashboard is built from. PURE — no
 * React, so a server component can style a <Link> with the same vocabulary a
 * client <Button> uses.
 */

/** `next` is the orange one: the next tap. At most one on a screen. */
export type Variant = 'next' | 'primary' | 'secondary' | 'success' | 'ghost' | 'onDark'
export type Size = 'sm' | 'md' | 'lg'

const BASE =
  'inline-flex items-center justify-center gap-2 rounded-md text-center font-semibold transition-colors ' +
  'disabled:cursor-not-allowed disabled:opacity-60'

const VARIANT: Record<Variant, string> = {
  next: 'bg-accent-500 text-ink hover:bg-accent-400',
  primary: 'bg-brand text-white hover:bg-brand-dark',
  secondary: 'border border-field bg-white text-ink hover:bg-neutral-100',
  success: 'bg-green-700 text-white hover:bg-green-800',
  ghost: 'text-neutral-600 underline underline-offset-4 hover:text-ink',
  onDark: 'border border-green-200 text-white hover:bg-brand-dark',
}

// Every size is at least 44px tall on a phone. `sm` tightens on a laptop only.
const SIZE: Record<Size, string> = {
  sm: 'min-h-11 px-4 text-sm sm:min-h-9 sm:px-3.5',
  md: 'min-h-11 px-5 text-sm',
  lg: 'min-h-[3.25rem] px-6 text-base',
}

export function buttonClass(variant: Variant = 'secondary', size: Size = 'md'): string {
  if (variant === 'ghost') return `${BASE} ${VARIANT.ghost} min-h-11 px-1 text-sm ${size === 'sm' ? 'sm:min-h-9' : ''}`
  return `${BASE} ${VARIANT[variant]} ${SIZE[size]}`
}

/** Every text input, select and textarea. 16px on a phone, or iOS zooms the page. */
export const inputClass =
  'min-h-11 w-full min-w-0 rounded-md border border-field bg-white px-3 py-2 text-base text-ink sm:text-sm ' +
  'placeholder:text-neutral-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25'

/** A plain link inside text. */
export const linkClass = 'underline underline-offset-4 hover:text-ink'
