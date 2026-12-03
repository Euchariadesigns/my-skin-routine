import { describe, expect, it } from 'vitest'
import { guessName, tidyName, type ReadWord } from './nameGuess'

/** A line of words at a given height, left to right from x. */
function line(text: string, y: number, height: number, confidence = 90, x = 100): ReadWord[] {
  let at = x
  return text.split(' ').map(w => {
    const word = { text: w, confidence, x0: at, x1: at + w.length * height * 0.6, y0: y, y1: y + height }
    at = word.x1 + height * 0.3
    return word
  })
}

describe('reading a name from a photo', () => {
  it('tidies up shouting capitals but keeps short ones', () => {
    expect(tidyName('ACWELL')).toBe('Acwell')
    expect(tidyName('NUMBUZIN No.3')).toBe('Numbuzin No.3')
    expect(tidyName('Sun Cream SPF50+')).toBe('Sun Cream SPF50+')
    expect(tidyName('“Hada Labo”,')).toBe('Hada Labo')
  })

  it('picks the biggest clear text, and offers it with the line under it', () => {
    const guess = guessName([
      line('ACWELL', 100, 80),
      line('Licorice pH Balancing Cleansing Toner', 200, 40),
      line('Ingredients: Water, Glycerin, Butylene Glycol', 600, 14),
      line('150 ml', 700, 18),
    ])
    expect(guess.suggestions).toEqual(['Acwell', 'Acwell Licorice pH Balancing Cleansing Toner', 'Licorice pH Balancing Cleansing Toner'])
    expect(guess.box).toMatchObject({ y0: 100, y1: 240 })
  })

  it('joins a name that wraps onto two lines', () => {
    const guess = guessName([
      line('ACWELL', 100, 80),
      line('Licorice pH Balancing', 200, 34),
      line('Cleansing Toner', 244, 34),
      line('150 ml', 700, 18),
    ])
    expect(guess.suggestions).toEqual(['Acwell', 'Acwell Licorice pH Balancing Cleansing Toner', 'Licorice pH Balancing Cleansing Toner'])
  })

  it('ignores blurry or garbled text', () => {
    const guess = guessName([
      line('~~ |/ ii', 50, 120, 90),
      line('Numbuzin', 300, 60, 88),
      line('LOREMIPSUM', 400, 70, 30),
    ])
    expect(guess.suggestions[0]).toBe('Numbuzin')
  })

  it('finds nothing in a photo with no readable words', () => {
    expect(guessName([line('|| ~', 10, 40), line('12 3', 80, 40)]).suggestions).toEqual([])
  })
})
