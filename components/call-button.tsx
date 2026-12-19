'use client'

import { useRouter } from 'next/navigation'
import { Icon } from '@/components/icon'
import { buttonClass, type Size, type Variant } from '@/components/ui/styles'

/**
 * Opens the dialler, and puts the lead on the screen behind it. When he hangs
 * up, the place to write what they said is already there.
 */
export function CallButton({ phone, then, variant = 'primary', size = 'sm', children = 'Call', className = '' }: {
  phone: string
  /** Where to be when the call ends. */
  then?: string
  variant?: Variant
  size?: Size
  children?: React.ReactNode
  className?: string
}) {
  const router = useRouter()
  return (
    <a
      href={`tel:${phone}`}
      onClick={then ? () => router.push(then) : undefined}
      className={`${buttonClass(variant, size)} ${className}`}
    >
      <Icon name="phone" size={18} />
      {children}
    </a>
  )
}
