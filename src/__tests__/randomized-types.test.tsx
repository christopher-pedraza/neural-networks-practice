import { readFileSync } from 'node:fs'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { QuestionView } from '../components/QuestionView'
import { buildCodeChoice, buildSlotOptions, gradeCodeChoice, parseCodeLine } from '../lib/codeChoice'
import { drawVariables, instantiateCalc } from '../lib/generate'
import { evalFormula, FormulaError, renderTemplate } from '../lib/formula'
import { normalize } from '../lib/normalize'
import { makeRng, rerollSeed } from '../lib/random'
import { parseQuestions } from '../lib/data'
import type { CodeChoiceQuestion, CodeSlot, GeneratedCalcQuestion, Question } from '../types'

const examples = parseQuestions(readFileSync('public/data/questions/archived/examples_randomized.jsonl', 'utf8'), 'x.jsonl')

describe('evalFormula', () => {
  it('follows precedence, associativity and parentheses', () => {
    expect(evalFormula('1 + 2 * 3')).toBe(7)
    expect(evalFormula('(1 + 2) * 3')).toBe(9)
    expect(evalFormula('2 ^ 3 ^ 2')).toBe(512)
    expect(evalFormula('2 ** 10')).toBe(1024)
    expect(evalFormula('-2 ^ 2')).toBe(-4)
    expect(evalFormula('7 % 4 + 10 / 4')).toBe(5.5)
  })
  it('knows variables, constants and functions', () => {
    expect(evalFormula('floor((H + 2*p - k)/s) + 1', { H: 28, p: 1, k: 5, s: 2 })).toBe(13)
    expect(evalFormula('max(1, 5, 3) + min(4, 2) + pow(2, 3) + abs(-1)')).toBe(16)
    expect(evalFormula('ceil(7/2) + round(2.5) + trunc(-1.7) + sqrt(16)')).toBe(4 + 3 - 1 + 4)
    expect(evalFormula('ln(e) + log10(1000) + log2(8)')).toBeCloseTo(7)
    expect(evalFormula('pi')).toBeCloseTo(Math.PI)
  })
  it('compares and combines conditions as 1 / 0', () => {
    expect(evalFormula('3 < 4 && 4 <= 4')).toBe(1)
    expect(evalFormula('3 > 4 || !0')).toBe(1)
    expect(evalFormula('(10 + 2 - 3) % 3 == 0')).toBe(1)
    expect(evalFormula('0.1 * 3 == 0.3')).toBe(1) // float noise is tolerated
    expect(evalFormula('2 != 2')).toBe(0)
  })
  it('rejects bad input instead of guessing', () => {
    for (const bad of ['', '1 +', '(1', 'x', 'foo(1)', 'floor()', 'floor(1, 2)', '1 / 0', '5 % 0', 'sqrt(-1)', '1 2', 'process.exit()'])
      expect(() => evalFormula(bad), bad).toThrow(FormulaError)
  })
})

describe('renderTemplate', () => {
  it('substitutes any formula and optional decimals', () => {
    expect(renderTemplate('{{a}} + {{ b }} = {{a + b}}', { a: 2, b: 3 })).toBe('2 + 3 = 5')
    expect(renderTemplate('{{x:2}} and {{x / 3}}', { x: 1 })).toBe('1.00 and 0.3333333333')
    expect(renderTemplate('$H_{out}$ stays', {})).toBe('$H_{out}$ stays')
  })
})

describe('generated_calc', () => {
  const tpl: GeneratedCalcQuestion = {
    id: 't', type: 'generated_calc', category: 'c', title: 't',
    prompt: 'H={{H}}, k={{k}}, s={{s}}, doubled={{two}}',
    variables: { H: { min: 10, max: 40, step: 5 }, k: { choices: [3, 5] }, s: { choices: [1, 2, 3] }, two: { formula: 'H * 2' } },
    constraints: ['(H - k) % s == 0'],
    parts: [{ id: 'out', label: 'out', formula: 'floor((H - k)/s) + 1', unit: '{{s}} px' }],
    explanation: 'worked: {{(H - k)/s + 1}}',
  }

  it('is reproducible per seed and varies across seeds', () => {
    expect(instantiateCalc(tpl, 7)).toEqual(instantiateCalc(tpl, 7))
    expect(new Set(Array.from({ length: 30 }, (_, i) => instantiateCalc(tpl, i).prompt)).size).toBeGreaterThan(5)
  })
  it('always satisfies the constraints and computes the answers from the drawn numbers', () => {
    for (let seed = 0; seed < 100; seed++) {
      const env = drawVariables(tpl, makeRng(seed))
      expect((env.H - env.k) % env.s).toBe(0)
      expect(env.two).toBe(env.H * 2)
      const inst = instantiateCalc(tpl, seed)
      expect(inst.type).toBe('calculation')
      expect(inst.prompt).toBe(`H=${env.H}, k=${env.k}, s=${env.s}, doubled=${env.two}`)
      expect(inst.parts[0].value).toBe((env.H - env.k) / env.s + 1)
      expect(inst.parts[0].unit).toBe(`${env.s} px`)
      expect(inst.explanation).toBe(`worked: ${inst.parts[0].value}`)
    }
  })
  it('steps through decimals without float noise and stays inside the range', () => {
    const q = { ...tpl, variables: { lr: { min: 0.1, max: 0.5, step: 0.1 } }, constraints: undefined }
    const seen = new Set<number>()
    for (let seed = 0; seed < 200; seed++) seen.add(drawVariables(q, makeRng(seed)).lr)
    expect([...seen].sort()).toEqual([0.1, 0.2, 0.3, 0.4, 0.5])
  })
  it('gives up with a clear error when the constraints cannot hold', () => {
    expect(() => drawVariables({ ...tpl, constraints: ['H > 100'] }, makeRng(1))).toThrow(/constraints could not be satisfied/)
  })
  it('the shipped examples instantiate for many seeds', () => {
    for (const q of examples.filter((x): x is GeneratedCalcQuestion => x.type === 'generated_calc'))
      for (let seed = 0; seed < 100; seed++) expect(() => instantiateCalc(q, seed), q.id).not.toThrow()
  })
})

describe('code_choice options', () => {
  const slot: CodeSlot = {
    id: 's',
    answers: ['optimizer.zero_grad()', 'optimizer.zero_grad(set_to_none=True)'],
    distractors: Array.from({ length: 8 }, (_, i) => ({ text: `wrong_${i}()`, why: `reason number ${i}` })),
  }

  it('always shows exactly one accepted answer plus show-1 distractors', () => {
    for (let seed = 0; seed < 200; seed++) {
      const opts = buildSlotOptions(slot, makeRng(seed))
      expect(opts).toHaveLength(4)
      const correct = opts.filter((o) => o.correct)
      expect(correct).toHaveLength(1)
      expect(slot.answers).toContain(correct[0].text)
      expect(opts.filter((o) => !o.correct).every((o) => o.why?.startsWith('reason'))).toBe(true)
      expect(new Set(opts.map((o) => o.text)).size).toBe(4)
    }
  })
  it('varies the accepted answer, the distractors and the position between seeds', () => {
    const shown = Array.from({ length: 100 }, (_, seed) => buildSlotOptions(slot, makeRng(seed)))
    expect(new Set(shown.map((o) => o.find((x) => x.correct)!.text))).toEqual(new Set(slot.answers))
    expect(new Set(shown.flatMap((o) => o.filter((x) => !x.correct).map((x) => x.text))).size).toBe(8)
    expect(new Set(shown.map((o) => o.findIndex((x) => x.correct)))).toEqual(new Set([0, 1, 2, 3]))
  })
  it('honours `show` and a pool smaller than it', () => {
    expect(buildSlotOptions({ ...slot, show: 6 }, makeRng(1))).toHaveLength(6)
    expect(buildSlotOptions({ ...slot, show: 2 }, makeRng(1))).toHaveLength(2)
    expect(buildSlotOptions({ ...slot, show: 6, distractors: slot.distractors.slice(0, 2) }, makeRng(1))).toHaveLength(3)
  })
  it('never offers a distractor that equals an accepted answer (after normalisation)', () => {
    const sneaky = { ...slot, distractors: [{ text: 'optimizer.zero_grad( )', why: 'identical to the answer' }, ...slot.distractors] }
    for (let seed = 0; seed < 100; seed++)
      for (const o of buildSlotOptions({ ...sneaky, show: 6 }, makeRng(seed)))
        if (!o.correct) expect(slot.answers.map(normalize)).not.toContain(normalize(o.text))
  })
  it('is reproducible per seed', () => {
    const q = examples.find((x) => x.type === 'code_choice') as CodeChoiceQuestion
    expect(buildCodeChoice(q, 5)).toEqual(buildCodeChoice(q, 5))
    expect(buildCodeChoice(q, 5)).not.toEqual(buildCodeChoice(q, rerollSeed(5, 1)))
  })
  it('grades a pick per slot; unanswered slots are wrong', () => {
    const options = { a: [{ text: 'x', correct: false }, { text: 'y', correct: true }], b: [{ text: 'z', correct: true }] }
    expect([...gradeCodeChoice(options, { a: 1 })]).toEqual([['a', true], ['b', false]])
    expect([...gradeCodeChoice(options, { a: 0, b: 0 })]).toEqual([['a', false], ['b', true]])
  })
  it('splits code lines into text and slot markers', () => {
    expect(parseCodeLine('    <<SLOT:a>>')).toEqual([{ text: '    ' }, { slot: 'a' }])
    expect(parseCodeLine('x = <<SLOT:a>> + <<SLOT:b-2>>')).toEqual([{ text: 'x = ' }, { slot: 'a' }, { text: ' + ' }, { slot: 'b-2' }])
  })
})

describe('QuestionView: code_choice', () => {
  const q = examples.find((x) => x.id === 'extra-pick-train-step-01') as Question
  function setup(seed = 1) {
    const onGraded = vi.fn()
    const onNext = vi.fn()
    render(<QuestionView q={q} seed={seed} onGraded={onGraded} onNext={onNext} onOpenReference={vi.fn()} />)
    return { onGraded, onNext, user: userEvent.setup() }
  }
  // Lines that are right for one slot are deliberate distractors in another (zero_grad vs step), so check per slot.
  const correctFor: Record<number, string[]> = {
    1: ['optimizer.zero_grad()', 'optimizer.zero_grad(set_to_none=True)'],
    2: ['loss.backward()'],
    3: ['optimizer.step()'],
  }
  const slotGroup = (n: number) => screen.getByRole('group', { name: `Line ${n}` })
  const radios = (n: number) => Array.from(slotGroup(n).querySelectorAll('input'))
  const optionText = (radio: HTMLInputElement) => radio.closest('label')!.textContent!.replace(/^[A-F]/, '')

  it('shows 4 options per line, needs every line picked, and lists the code with slots', () => {
    setup()
    expect(screen.getAllByRole('group')).toHaveLength(3)
    for (const n of [1, 2, 3]) expect(radios(n)).toHaveLength(4)
    expect(screen.getByRole('button', { name: 'Check' })).toBeDisabled()
    expect(screen.getByLabelText('Code with missing lines').textContent).toContain('choose line 2')
  })

  it('always contains a correct option for each line, whatever the seed', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { unmount } = render(<QuestionView q={q} seed={seed} onGraded={vi.fn()} onNext={vi.fn()} onOpenReference={vi.fn()} />)
      for (const n of [1, 2, 3]) expect(radios(n).map(optionText).some((t) => correctFor[n].includes(t))).toBe(true)
      unmount()
    }
  })

  it('grades all correct picks, locks, and explains the options', async () => {
    const { user, onGraded } = setup()
    for (const n of [1, 2, 3]) await user.click(radios(n).find((r) => correctFor[n].includes(optionText(r)))!)
    expect(screen.getByLabelText('Code with missing lines').textContent).toContain('loss.backward()')
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(onGraded).toHaveBeenCalledWith(true)
    expect(screen.getByText(/Correct!/)).toBeInTheDocument()
    expect(screen.getAllByText(/Incorrect option\./).length).toBe(9)
    radios(1).forEach((r) => expect(r).toBeDisabled()) // the whole fieldset is disabled
    expect(screen.getByRole('button', { name: /Next question/ })).toBeInTheDocument()
  })

  it('a wrong pick fails the question and shows why that line is wrong', async () => {
    const { user, onGraded } = setup()
    await user.click(radios(1).find((r) => correctFor[1].includes(optionText(r)))!)
    await user.click(radios(2).find((r) => correctFor[2].includes(optionText(r)))!)
    await user.click(radios(3).find((r) => !correctFor[3].includes(optionText(r)))!)
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(onGraded).toHaveBeenCalledWith(false)
    expect(screen.getByText(/2 of 3 lines correct/)).toBeInTheDocument()
    expect(screen.getByText(/✗ Incorrect — you chose this\./)).toBeInTheDocument()
  })

  it('"Shuffle options" re-draws the options and resets the answer', async () => {
    const { user } = setup()
    const before = [1, 2, 3].map((n) => radios(n).map(optionText).join('|')).join('||')
    await user.click(radios(1)[0])
    let changed = false
    for (let i = 0; i < 10 && !changed; i++) {
      await user.click(screen.getByRole('button', { name: /Shuffle options/ }))
      changed = [1, 2, 3].map((n) => radios(n).map(optionText).join('|')).join('||') !== before
    }
    expect(changed).toBe(true)
    expect(radios(1).every((r) => !r.checked)).toBe(true)
  })
})

describe('QuestionView: generated_calc', () => {
  const q: GeneratedCalcQuestion = {
    id: 'g', type: 'generated_calc', category: 'c', title: 'Doubling',
    prompt: 'What is {{a}} times {{b}}?',
    variables: { a: { min: 2, max: 9 }, b: { min: 2, max: 9 } },
    parts: [{ id: 'p', label: 'Product', formula: 'a * b' }],
    explanation: '{{a}} times {{b}} is {{a * b}}, which needs a long enough explanation.',
  }
  const promptNumbers = () => {
    const m = /What is (\d+) times (\d+)\?/.exec(document.body.textContent ?? '')!
    return [Number(m[1]), Number(m[2])]
  }
  function setup(seed = 3) {
    const onGraded = vi.fn()
    render(<QuestionView q={q} seed={seed} onGraded={onGraded} onNext={vi.fn()} onOpenReference={vi.fn()} />)
    return { onGraded, user: userEvent.setup() }
  }

  it('shows drawn numbers, labels the type, and grades against the formula', async () => {
    const { user, onGraded } = setup()
    const [a, b] = promptNumbers()
    expect(screen.getByText('Randomized calculation')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Product'), String(a * b + 1))
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(onGraded).toHaveBeenLastCalledWith(false)
    await user.clear(screen.getByLabelText('Product'))
    await user.type(screen.getByLabelText('Product'), `${a}*${b}`)
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByText(/Correct!/)).toBeInTheDocument()
    expect(screen.getByText(new RegExp(`${a} times ${b} is ${a * b}`))).toBeInTheDocument()
  })

  it('"New numbers" re-rolls the values and clears typed answers', async () => {
    const { user } = setup()
    const first = promptNumbers().join('x')
    await user.type(screen.getByLabelText('Product'), '12')
    const seen = new Set([first])
    for (let i = 0; i < 15; i++) {
      await user.click(screen.getByRole('button', { name: /New numbers/ }))
      seen.add(promptNumbers().join('x'))
    }
    expect(seen.size).toBeGreaterThan(3)
    expect(screen.getByLabelText('Product')).toHaveValue('')
  })

  it('shows the solution computed from the current numbers', async () => {
    const { user } = setup(11)
    const [a, b] = promptNumbers()
    await user.click(screen.getByRole('button', { name: 'Show solution' }))
    expect(screen.getByLabelText('Product')).toHaveValue(String(a * b))
  })
})
