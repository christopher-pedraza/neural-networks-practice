// Seedable randomness for the question types that vary between showings (code_choice option
// sampling, generated_calc variable sampling). Pure and dependency-free so the data validator can
// import it under plain Node, like normalize.ts. Seeding makes every instance reproducible, which
// the tests and the validator rely on.

export type Rng = () => number

/** mulberry32: tiny, fast and good enough for shuffling and picking practice values. Returns [0, 1). */
export function makeRng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function newSeed(): number {
  return Math.floor(Math.random() * 0x100000000)
}

/** A different seed for the n-th re-roll of the same question. */
export function rerollSeed(base: number, n: number): number {
  return (base + Math.imul(n, 0x9e3779b9)) >>> 0
}

export function shuffled<T>(items: readonly T[], rng: Rng): T[] {
  const a = items.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export function pick<T>(items: readonly T[], rng: Rng): T {
  return items[Math.floor(rng() * items.length)]
}
