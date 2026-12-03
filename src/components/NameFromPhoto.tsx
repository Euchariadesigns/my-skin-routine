import { useEffect, useRef, useState } from 'react'
import { readName } from '../lib/readName'

type Reading =
  | { state: 'idle' }
  | { state: 'busy' }
  | { state: 'none' }
  | { state: 'done'; suggestions: string[]; zoomUrl?: string; filled: boolean }

/**
 * Reads the product name from a photo. If the name field is still empty, fills it in.
 * The person can always pick another suggestion or type their own.
 */
export function useNameReader(name: string, setName: (name: string) => void) {
  const [reading, setReading] = useState<Reading>({ state: 'idle' })
  const nameRef = useRef(name)
  nameRef.current = name
  const run = useRef(0)
  const zoomRef = useRef<string | undefined>(undefined)

  const clearZoom = () => {
    if (zoomRef.current) URL.revokeObjectURL(zoomRef.current)
    zoomRef.current = undefined
  }
  useEffect(() => clearZoom, [])

  const read = async (photo: Blob) => {
    const id = ++run.current
    clearZoom()
    setReading({ state: 'busy' })
    try {
      const r = await readName(photo)
      if (id !== run.current) return
      if (!r.suggestions.length) return setReading({ state: 'none' })
      const zoomUrl = r.zoom ? URL.createObjectURL(r.zoom) : undefined
      zoomRef.current = zoomUrl
      const filled = !nameRef.current.trim()
      if (filled) setName(r.suggestions[0])
      setReading({ state: 'done', suggestions: r.suggestions, zoomUrl, filled })
    } catch {
      if (id === run.current) setReading({ state: 'none' })
    }
  }

  const reset = () => {
    run.current++
    clearZoom()
    setReading({ state: 'idle' })
  }

  return { reading, read, reset }
}

export function NameFromPhoto({ reading, name, onUse, group }: {
  reading: Reading
  name: string
  onUse: (name: string) => void
  /** A unique name for the suggestion chips on this screen. */
  group: string
}) {
  if (reading.state === 'idle') return null
  if (reading.state === 'busy') {
    return <p className="readname-status" role="status"><span className="readname-dot" aria-hidden="true" />Reading the name on your photo…</p>
  }
  if (reading.state === 'none') {
    return <p className="readname-status" role="status">We couldn’t read a name on this photo. Type it as it’s written on the bottle.</p>
  }
  return (
    <div className="readname" role="status">
      {reading.zoomUrl && <img className="readname-zoom" src={reading.zoomUrl} alt="Close-up of the name on your photo" />}
      <p className="readname-status">
        {reading.filled ? 'We copied the name from your photo. Check it matches the bottle.' : 'Here’s what we read on your photo.'}
      </p>
      <div className="chips">
        {reading.suggestions.map(s => (
          <label key={s}>
            <input type="radio" name={group} checked={name.trim() === s} onChange={() => onUse(s)} />
            <span>{s}</span>
          </label>
        ))}
      </div>
    </div>
  )
}
