'use client'

import { useState } from 'react'
import { buttonClass } from '@/components/ui/styles'

/** Gets a worker's own bot link to them. The phone's share sheet where there is one, and copy everywhere. */
export function ShareLink({ link, name }: { link: string; name: string }) {
  const [said, setSaid] = useState('')
  const text = `Hello ${name}. Tap this link once and press Start. Your flyer work will come there.`

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setSaid('Copied. Paste it in a message to them.')
    } catch {
      setSaid('Could not copy. Press and hold the link instead.')
    }
  }

  return (
    <div>
      <p className="select-all break-all rounded-md bg-neutral-50 px-3 py-2 font-mono text-xs">{link}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <a
          href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`}
          target="_blank" rel="noreferrer" className={buttonClass('primary', 'sm')}
        >
          Share on Telegram
        </a>
        <button type="button" onClick={copy} className={buttonClass('secondary', 'sm')}>Copy link</button>
      </div>
      <p role="status" className="mt-1 text-sm text-neutral-600">{said}</p>
    </div>
  )
}
