/*
 * Reads the name off a product photo, on the phone. The photo never leaves it.
 * The text reader (Tesseract) is only downloaded the first time it's needed, then cached.
 */
import type { Worker } from 'tesseract.js'
import { guessName, type Box, type ReadWord } from '../domain/nameGuess'

export interface NameReading {
  suggestions: string[]
  /** A close-up of the part of the photo with the name. */
  zoom?: Blob
}

let worker: Promise<Worker> | undefined

function getWorker(): Promise<Worker> {
  worker ??= (async () => {
    const mod = await import('tesseract.js')
    const T = ((mod as unknown as { default?: typeof mod }).default ?? mod)
    const w = await T.createWorker('eng')
    // Labels have text scattered around, not paragraphs.
    await w.setParameters({ tessedit_pageseg_mode: T.PSM.SPARSE_TEXT })
    return w
  })()
  worker.catch(() => { worker = undefined })
  return worker
}

/** Starts downloading the reader early, for example when the camera opens. */
export function warmUpReader(): void {
  getWorker().catch(() => undefined)
}

/** The photo, upright and at most `max` pixels on its longest side, turned by `turns` quarter turns. */
function draw(bitmap: ImageBitmap, max: number, turns: number, grey: boolean): HTMLCanvasElement {
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
  const w = Math.round(bitmap.width * scale), h = Math.round(bitmap.height * scale)
  const sideways = turns % 2 === 1
  const canvas = document.createElement('canvas')
  canvas.width = sideways ? h : w
  canvas.height = sideways ? w : h
  const ctx = canvas.getContext('2d')!
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.rotate((turns * Math.PI) / 2)
  // Grey and a little more contrast helps the reader with shiny, coloured labels.
  if (grey) ctx.filter = 'grayscale(1) contrast(1.25)'
  ctx.drawImage(bitmap, -w / 2, -h / 2, w, h)
  return canvas
}

function crop(canvas: HTMLCanvasElement, box: Box): Promise<Blob | null> {
  const pad = Math.max(16, (box.y1 - box.y0) * 0.6)
  const x0 = Math.max(0, box.x0 - pad), y0 = Math.max(0, box.y0 - pad)
  const x1 = Math.min(canvas.width, box.x1 + pad), y1 = Math.min(canvas.height, box.y1 + pad)
  const scale = Math.min(1, 720 / (x1 - x0))
  const out = document.createElement('canvas')
  out.width = Math.round((x1 - x0) * scale)
  out.height = Math.round((y1 - y0) * scale)
  out.getContext('2d')!.drawImage(canvas, x0, y0, x1 - x0, y1 - y0, 0, 0, out.width, out.height)
  return new Promise(res => out.toBlob(res, 'image/jpeg', 0.85))
}

/** Reads the photo and suggests names. Turns the photo if the text looks sideways. */
export async function readName(file: Blob): Promise<NameReading> {
  const [w, bitmap] = await Promise.all([getWorker(), createImageBitmap(file, { imageOrientation: 'from-image' })])
  let best: { guess: ReturnType<typeof guessName>; turns: number; score: number } | undefined
  for (const turns of [0, 1, 3]) {
    const { data } = await w.recognize(draw(bitmap, 1600, turns, true), {}, { blocks: true, text: false })
    const lines: ReadWord[][] = (data.blocks ?? []).flatMap(b => b.paragraphs.flatMap(p => p.lines.map(l =>
      l.words.map(wd => ({ text: wd.text, confidence: wd.confidence, ...wd.bbox })))))
    const guess = guessName(lines)
    const score = guess.suggestions.length && guess.box ? (guess.box.y1 - guess.box.y0) * lines.length ** 0.25 : 0
    if (score && (!best || score > best.score)) best = { guess, turns, score }
    // Upright text that reads well: no need to try turning the photo.
    if (turns === 0 && best && best.guess.suggestions.length) break
  }
  // The close-up is in colour, cut from the photo turned the same way the text was read.
  const zoom = best?.guess.box ? await crop(draw(bitmap, 1600, best.turns, false), best.guess.box) : null
  bitmap.close?.()
  if (!best) return { suggestions: [] }
  return { suggestions: best.guess.suggestions, zoom: zoom ?? undefined }
}
