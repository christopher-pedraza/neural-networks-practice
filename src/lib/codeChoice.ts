// Option assembly and grading for code_choice questions. Pure and dependency-free (shared with
// scripts/validate-data.mjs).

import type { CodeChoiceQuestion, CodeSlot } from '../types'
import { normalize } from './normalize.ts'
import { makeRng, pick, shuffled, type Rng } from './random.ts'

export const DEFAULT_SHOW = 4
export const SLOT_MARKER = /<<SLOT:([A-Za-z0-9_-]+)>>/g

export interface SlotOption {
  text: string
  correct: boolean
  /** Why a wrong option is wrong; absent for the correct one. */
  why?: string
}

/**
 * The options for one slot: ONE random accepted answer plus random distractors from the pool,
 * shuffled. The correct line is always present, but which of the accepted lines it is (and which
 * wrong lines surround it) changes with the rng. Distractors that match an accepted answer after
 * normalisation are never offered, so a valid answer can't be shown as "wrong".
 */
export function buildSlotOptions(slot: CodeSlot, rng: Rng): SlotOption[] {
  const accepted = new Set(slot.answers.map(normalize))
  const seen = new Set<string>()
  const pool = slot.distractors.filter((d) => {
    const n = normalize(d.text)
    if (accepted.has(n) || seen.has(n)) return false
    seen.add(n)
    return true
  })
  const show = Math.max(2, slot.show ?? DEFAULT_SHOW)
  const wrong = shuffled(pool, rng).slice(0, show - 1)
  return shuffled(
    [
      { text: pick(slot.answers, rng), correct: true },
      ...wrong.map((d) => ({ text: d.text, correct: false, why: d.why })),
    ],
    rng,
  )
}

/** One concrete showing of the question: the options of every slot, keyed by slot id. */
export function buildCodeChoice(q: CodeChoiceQuestion, seed: number): Record<string, SlotOption[]> {
  const rng = makeRng(seed)
  return Object.fromEntries(q.slots.map((s) => [s.id, buildSlotOptions(s, rng)]))
}

/** Verdict per slot id; an unanswered slot is wrong. */
export function gradeCodeChoice(
  options: Readonly<Record<string, readonly SlotOption[]>>,
  picks: Readonly<Record<string, number>>,
): Map<string, boolean> {
  return new Map(Object.entries(options).map(([id, opts]) => [id, picks[id] !== undefined && !!opts[picks[id]]?.correct]))
}

export type CodeSegment = { text: string } | { slot: string }

/** Splits one line of `code` into literal text and `<<SLOT:id>>` markers. */
export function parseCodeLine(line: string): CodeSegment[] {
  const out: CodeSegment[] = []
  let last = 0
  for (const m of line.matchAll(SLOT_MARKER)) {
    if (m.index > last) out.push({ text: line.slice(last, m.index) })
    out.push({ slot: m[1] })
    last = m.index + m[0].length
  }
  if (last < line.length) out.push({ text: line.slice(last) })
  return out
}
