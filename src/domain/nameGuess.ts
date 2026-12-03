/*
 * Picking a product's name out of the text read from a photo of it.
 * The name is usually the biggest, clearest text on the label; the brand and the product line
 * often sit right next to each other, so that pair is offered too.
 */

export interface Box {
  x0: number
  y0: number
  x1: number
  y1: number
}

export interface ReadWord extends Box {
  text: string
  /** 0 to 100 */
  confidence: number
}

export interface NameGuess {
  /** Best first. At most three. */
  suggestions: string[]
  /** Where the best suggestion sits in the photo. */
  box?: Box
}

interface Candidate extends Box {
  text: string
  height: number
  confidence: number
}

const LETTER = /\p{L}/u
const KEEP = /[^\p{L}\p{N} &'+\-.%/]/gu

/** "ACWELL" becomes "Acwell". Short capitals like SPF or AHA, and words with numbers, stay as they are. */
export function tidyName(text: string): string {
  return text
    .replace(KEEP, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[\s&'+\-.%/]+|[\s&'\-./]+$/g, '')
    .split(' ')
    .map(w => (/^\p{Lu}{4,}$/u.test(w) ? w[0] + w.slice(1).toLowerCase() : w))
    .join(' ')
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length ? s[Math.floor(s.length / 2)] : 0
}

/** Turns one line of read words into a name candidate, or nothing if it looks like noise. */
export function candidateFrom(words: ReadWord[]): Candidate | undefined {
  const kept = words.filter(w => w.confidence >= 45 && LETTER.test(w.text) && (w.text.length > 1 || /\p{N}/u.test(w.text)))
  if (!kept.length) return undefined
  const text = tidyName(kept.map(w => w.text).join(' '))
  const letters = [...text].filter(c => LETTER.test(c)).length
  if (letters < 3 || text.length > 48 || letters / text.replace(/ /g, '').length < 0.6) return undefined
  const confidence = kept.reduce((n, w) => n + w.confidence, 0) / kept.length
  if (confidence < 55) return undefined
  return {
    text,
    confidence,
    height: median(kept.map(w => w.y1 - w.y0)),
    x0: Math.min(...kept.map(w => w.x0)), y0: Math.min(...kept.map(w => w.y0)),
    x1: Math.max(...kept.map(w => w.x1)), y1: Math.max(...kept.map(w => w.y1)),
  }
}

const union = (a: Box, b: Box): Box => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) })

/** Joins a name that wraps onto the next line: same size of text, right underneath, overlapping. */
function joinWrapped(cands: Candidate[]): Candidate[] {
  const out: Candidate[] = []
  for (const c of [...cands].sort((a, b) => a.y0 - b.y0)) {
    const prev = out.find(p => {
      const big = Math.max(p.height, c.height)
      return Math.min(p.height, c.height) / big >= 0.8
        && c.y0 - p.y1 >= -big * 0.3 && c.y0 - p.y1 <= big * 0.9
        && Math.min(c.x1, p.x1) > Math.max(c.x0, p.x0)
        && p.text.length + c.text.length < 60
    })
    if (!prev) {
      out.push({ ...c })
      continue
    }
    const n = prev.text.length + c.text.length
    Object.assign(prev, {
      text: `${prev.text} ${c.text}`,
      confidence: (prev.confidence * prev.text.length + c.confidence * c.text.length) / n,
      height: (prev.height + c.height) / 2,
      ...union(prev, c),
    })
  }
  return out
}

/** Ranks the lines read from a photo and suggests up to three names. */
export function guessName(lines: ReadWord[][]): NameGuess {
  const cands = joinWrapped(lines.map(candidateFrom).filter((c): c is Candidate => !!c))
  if (!cands.length) return { suggestions: [] }
  const score = (c: Candidate) => c.height * (c.confidence / 100)
  cands.sort((a, b) => score(b) - score(a))
  const top = cands[0]

  // The line printed right above or below the biggest one, if it's not much smaller: often brand + product.
  const partner = cands.slice(1)
    .filter(c => c.height >= top.height * 0.35)
    .filter(c => Math.min(c.x1, top.x1) > Math.max(c.x0, top.x0))
    .map(c => ({ c, gap: Math.max(c.y0 - top.y1, top.y0 - c.y1) }))
    .filter(({ gap }) => gap <= top.height * 1.6)
    .sort((a, b) => a.gap - b.gap)[0]?.c

  const together = partner ? [top, partner].sort((a, b) => a.y0 - b.y0).map(c => c.text).join(' ') : undefined
  const out: string[] = []
  for (const s of [top.text, together, partner?.text, cands[1]?.text]) {
    if (s && !out.some(o => o.toLowerCase() === s.toLowerCase())) out.push(s)
  }
  return { suggestions: out.slice(0, 3), box: partner ? union(top, partner) : top }
}
