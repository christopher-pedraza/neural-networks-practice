// Turns a generated_calc template into a concrete calculation question: draws the variables,
// checks the constraints, renders the `{{ }}` placeholders and computes every answer.
// Pure and dependency-free (shared with scripts/validate-data.mjs).

import type { CalculationQuestion, GeneratedCalcQuestion, VariableSpec } from '../types'
import { evalFormula, renderTemplate, type Env } from './formula.ts'
import { makeRng, pick, type Rng } from './random.ts'

/** Constraint-rejection budget. A template whose constraints are satisfied this rarely is a bad template. */
export const MAX_DRAWS = 2000

function drawVariable(name: string, spec: VariableSpec, env: Env, rng: Rng): number {
  if ('choices' in spec) return pick(spec.choices, rng)
  if ('formula' in spec) return evalFormula(spec.formula, env)
  const step = spec.step ?? 1
  const n = Math.floor((spec.max - spec.min) / step + 1e-9)
  if (!(step > 0) || n < 0) throw new Error(`variable "${name}": needs step > 0 and min <= max`)
  const v = spec.min + Math.floor(rng() * (n + 1)) * step
  return Number(v.toPrecision(12)) // 0.1 + 3 * 0.1 -> 0.4, not 0.4000000000000001
}

/** Draws every variable (in declaration order) until all `constraints` hold. Throws if they never do. */
export function drawVariables(q: Pick<GeneratedCalcQuestion, 'variables' | 'constraints'>, rng: Rng): Record<string, number> {
  for (let attempt = 0; attempt < MAX_DRAWS; attempt++) {
    const env: Record<string, number> = {}
    for (const [name, spec] of Object.entries(q.variables)) env[name] = drawVariable(name, spec, env, rng)
    if ((q.constraints ?? []).every((c) => evalFormula(c, env) !== 0)) return env
  }
  throw new Error(`constraints could not be satisfied in ${MAX_DRAWS} draws`)
}

/** One concrete, reproducible instance of the template (same seed -> same numbers). */
export function instantiateCalc(q: GeneratedCalcQuestion, seed: number): CalculationQuestion {
  const env = drawVariables(q, makeRng(seed))
  const text = (s: string) => renderTemplate(s, env)
  const { variables: _v, constraints: _c, parts, ...rest } = q
  return {
    ...rest,
    type: 'calculation',
    prompt: text(q.prompt),
    explanation: text(q.explanation),
    ...(q.code !== undefined && { code: text(q.code) }),
    ...(q.hints && { hints: q.hints.map(text) }),
    parts: parts.map((p) => ({
      id: p.id,
      ...(p.label !== undefined && { label: text(p.label) }),
      ...(p.unit !== undefined && { unit: text(p.unit) }),
      ...(p.tolerance !== undefined && { tolerance: p.tolerance }),
      value: Number(evalFormula(p.formula, env).toPrecision(12)),
    })),
  }
}
