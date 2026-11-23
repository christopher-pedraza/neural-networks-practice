import { useMemo, useRef, useState, type FormEvent } from 'react'
import type { CodeChoiceQuestion } from '../types'
import { buildCodeChoice, gradeCodeChoice, parseCodeLine } from '../lib/codeChoice'
import { ActionBar } from './ActionBar'

interface Props {
  q: CodeChoiceQuestion
  /** Drives which accepted answer and which distractors are shown; a new seed re-draws every slot. */
  seed: number
  onGraded: (correct: boolean) => void
  onNext: () => void
  onBack?: () => void
}

const letter = (i: number) => String.fromCharCode(65 + i)

/** Multi-line options are indented to the column of the marker they replace. */
const indented = (text: string, indent: string) => text.split('\n').join(`\n${indent}`)

/**
 * Programming question where each missing line is picked from a list. The list is assembled per
 * showing (see lib/codeChoice.ts), so the same question looks different every time. Like multiple
 * choice there is no retry: checking locks the question and explains every wrong option.
 */
export function CodeChoice({ q, seed, onGraded, onNext, onBack }: Props) {
  const options = useMemo(() => buildCodeChoice(q, seed), [q, seed])
  const [picks, setPicks] = useState<Record<string, number>>({})
  const [checked, setChecked] = useState(false)
  const [revealed, setRevealed] = useState(false)
  const graded = useRef(false)

  const results = gradeCodeChoice(options, picks)
  const allCorrect = [...results.values()].every(Boolean)
  const done = checked || revealed
  const allPicked = q.slots.every((s) => picks[s.id] !== undefined)
  const number = new Map(q.slots.map((s, i) => [s.id, i + 1]))

  function finish(correct: boolean) {
    if (graded.current) return
    graded.current = true
    onGraded(correct)
  }

  function check(e: FormEvent) {
    e.preventDefault()
    if (done || !allPicked) return
    setChecked(true)
    finish(allCorrect)
  }

  function reveal() {
    setRevealed(true)
    finish(false)
  }

  /** What a slot shows inside the code: the picked line, the correct one once revealed, or a prompt to choose. */
  function renderSlot(id: string, indent: string) {
    const opts = options[id]
    const shown = revealed ? opts.find((o) => o.correct) : picks[id] !== undefined ? opts[picks[id]] : undefined
    const state = revealed ? 'revealed' : checked ? (results.get(id) ? 'ok' : 'bad') : shown ? 'picked' : ''
    return (
      <span className={`slot-fill ${state}`} data-slot={id}>
        <span className="slot-no">{number.get(id)}</span>
        {shown ? indented(shown.text, indent) : <span className="muted">choose line {number.get(id)}</span>}
      </span>
    )
  }

  return (
    <form className="answer-area" onSubmit={check}>
      <pre className="code" aria-label="Code with missing lines">
        {q.code.split('\n').map((line, i) => {
          const indent = /^\s*/.exec(line)?.[0] ?? ''
          return (
            <div className="code-line" key={i}>
              <span className="ln">{i + 1}</span>
              <span className="src">
                {parseCodeLine(line).map((s, j) =>
                  'text' in s ? <span key={j}>{s.text}</span> : <span key={j}>{renderSlot(s.slot, indent)}</span>,
                )}
                {line === '' && ' '}
              </span>
            </div>
          )
        })}
      </pre>

      {q.slots.map((slot) => {
        const opts = options[slot.id]
        const title = q.slots.length > 1 ? `Line ${number.get(slot.id)}` : 'Which line belongs here?'
        return (
          <fieldset key={slot.id} className="choices slot-choices" disabled={done} aria-label={title}>
            <legend>
              <strong>{title}</strong>
              {slot.label && <span className="muted"> — {slot.label}</span>}
            </legend>
            {opts.map((o, i) => {
              const isPicked = picks[slot.id] === i
              const state = !done ? '' : o.correct ? (isPicked ? 'ok' : 'missed') : isPicked ? 'bad' : ''
              return (
                <div key={i} className={`choice ${state} ${isPicked && !done ? 'picked' : ''}`}>
                  <label>
                    <input
                      type="radio"
                      name={`${q.id}:${slot.id}`}
                      checked={isPicked}
                      onChange={() => setPicks((p) => ({ ...p, [slot.id]: i }))}
                    />
                    <span className="choice-letter">{letter(i)}</span>
                    <code className="choice-code">{o.text}</code>
                  </label>
                  {done && (
                    <div className="choice-why">
                      <strong className={o.correct ? 'ok-text' : 'bad-text'}>
                        {o.correct
                          ? isPicked ? '✓ Correct — you chose this.' : revealed ? '✓ Correct option.' : '✓ Correct option — you missed it.'
                          : isPicked ? '✗ Incorrect — you chose this.' : 'Incorrect option.'}
                      </strong>{' '}
                      {o.correct ? slot.explanation : o.why}
                    </div>
                  )}
                </div>
              )
            })}
          </fieldset>
        )
      })}

      {checked && (
        <div className={`feedback ${allCorrect ? 'ok' : 'bad'}`}>
          {allCorrect
            ? '✅ Correct!'
            : `❌ ${[...results.values()].filter(Boolean).length} of ${q.slots.length} line${q.slots.length === 1 ? '' : 's'} correct.`}
        </div>
      )}

      {done && (
        <div className="solution">
          {q.slots.map((s) => (
            <div key={s.id} className="solution-item">
              <strong>{q.slots.length > 1 ? `Line ${number.get(s.id)}: ` : 'Accepted: '}</strong>
              {s.answers.map((a, i) => (
                <code key={i} className={i === 0 ? 'canonical' : ''}>
                  {a}
                </code>
              ))}
            </div>
          ))}
          {q.explanation && <p className="explanation">{q.explanation}</p>}
        </div>
      )}

      <ActionBar
        done={done}
        onNext={onNext}
        onBack={onBack}
        check={{ disabled: !allPicked }}
        reveal={{ label: 'Show solution', onClick: reveal }}
      />
    </form>
  )
}
