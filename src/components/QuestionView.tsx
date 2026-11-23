import { Fragment, useMemo, useState } from 'react'
import type { Question } from '../types'
import { FillBlank } from './FillBlank'
import { FindFix } from './FindFix'
import { Hints } from './Hints'
import { MultipleChoice } from './MultipleChoice'
import { Calculation } from './Calculation'
import { CodeChoice } from './CodeChoice'
import { OpenEnded } from './OpenEnded'
import { CodeBlock } from './CodeBlock'
import { RichText } from './RichText'
import { TYPE_LABEL } from '../lib/questionTypes'
import { instantiateCalc } from '../lib/generate'
import { newSeed, rerollSeed } from '../lib/random'

interface Props {
  q: Question
  onGraded: (correct: boolean) => void
  onNext: () => void
  /** Back to the previously shown question; undefined when there is none. */
  onBack?: () => void
  onOpenReference: (name: string) => void
  /** Show the per-blank placeholder text (a hint). Defaults to true. */
  showPlaceholders?: boolean
  /** Seed for the randomised types (code_choice, generated_calc). Random by default; tests pin it. */
  seed?: number
}

export function QuestionView({ q: source, onGraded, onNext, onBack, onOpenReference, showPlaceholders = true, seed }: Props) {
  // code_choice and generated_calc look different every time they are shown. `roll` counts re-rolls
  // ("New numbers" / "Shuffle options"); changing it remounts the part below the header with fresh state.
  const [baseSeed] = useState(() => seed ?? newSeed())
  const [roll, setRoll] = useState(0)
  const instanceSeed = rerollSeed(baseSeed, roll)
  const q = useMemo(
    () => (source.type === 'generated_calc' ? instantiateCalc(source, instanceSeed) : source),
    [source, instanceSeed],
  )
  const rerollLabel =
    source.type === 'generated_calc' ? '🎲 New numbers' : source.type === 'code_choice' ? '🎲 Shuffle options' : null
  // The related APIs name the functions you need to recall, so they stay hidden until asked for (per question).
  const [relatedShown, setRelatedShown] = useState(false)
  const [slidesShown, setSlidesShown] = useState(false)
  const slides = q.slides ?? []
  const related = q.related_reference ?? []
  return (
    <article className="question">
      <header className="q-header">
        <div className="chips">
          <span className="chip category">{q.category}</span>
          <span className="chip">{TYPE_LABEL[source.type]}</span>
          {q.difficulty && <span className={`chip diff-${q.difficulty}`}>{q.difficulty}</span>}
          {q.source?.lines && <span className="chip muted">lines {q.source.lines}</span>}
        </div>
        <h2>{q.title}</h2>
      </header>

      {q.type === 'fill_blank' || q.type === 'find_fix' || q.type === 'code_choice' ? (
        <section className="description">
          <h3>What this code does</h3>
          <p>{q.description}</p>
        </section>
      ) : (
        <>
          <section className="description prompt">
            <h3>Question</h3>
            <RichText text={q.prompt} />
          </section>
          {q.code && <CodeBlock code={q.code} />}
        </>
      )}

      {rerollLabel && (
        <div className="related">
          <button type="button" className="btn small" onClick={() => setRoll((r) => r + 1)}>
            {rerollLabel}
          </button>
          <span>{source.type === 'generated_calc' ? 'Same question, fresh values.' : 'Same code, different options.'}</span>
        </div>
      )}

      <Fragment key={roll}>
        {related.length > 0 && (
          <div className="related">
            <button
              type="button"
              className="btn small"
              aria-expanded={relatedShown}
              onClick={() => setRelatedShown((v) => !v)}
            >
              📚 {relatedShown ? 'Hide related APIs' : `Show related APIs (${related.length})`}
            </button>
            {relatedShown &&
              related.map((name) => (
                <button key={name} type="button" className="chip link" onClick={() => onOpenReference(name)}>
                  {name}
                </button>
              ))}
          </div>
        )}

        {slides.length > 0 && (
          <div className="related">
            <button
              type="button"
              className="btn small"
              aria-expanded={slidesShown}
              onClick={() => setSlidesShown((v) => !v)}
            >
              🎞 {slidesShown ? 'Hide course slides' : `Show course slides (${slides.length})`}
            </button>
            {slidesShown &&
              slides.map(({ deck, page }) => (
                <span key={`${deck}-${page}`} className="chip" title={`${deck}.pdf, printed slide number ${page}`}>
                  {deck.replace(/_/g, ' ')} · slide {page}
                </span>
              ))}
          </div>
        )}

        {q.hints && q.hints.length > 0 && <Hints hints={q.hints} />}

        {(() => {
          switch (q.type) {
            case 'fill_blank':
              return <FillBlank q={q} onGraded={onGraded} onNext={onNext} onBack={onBack} showPlaceholders={showPlaceholders} />
            case 'find_fix':
              return <FindFix q={q} onGraded={onGraded} onNext={onNext} onBack={onBack} />
            case 'code_choice':
              return <CodeChoice q={q} seed={instanceSeed} onGraded={onGraded} onNext={onNext} onBack={onBack} />
            case 'multiple_choice':
              return <MultipleChoice q={q} onGraded={onGraded} onNext={onNext} onBack={onBack} />
            case 'calculation':
            case 'param_count':
              return <Calculation q={q} onGraded={onGraded} onNext={onNext} onBack={onBack} />
            case 'open_ended':
              return <OpenEnded q={q} onGraded={onGraded} onNext={onNext} onBack={onBack} />
          }
        })()}
      </Fragment>
    </article>
  )
}
