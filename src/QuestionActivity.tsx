import { useLayoutEffect, useRef } from 'react'
import { FlaskConical, MoveRight } from 'lucide-react'
import type { WorksheetActivity } from '../supabase/functions/worksheet-links/activity'

export const PREDICTION_LIMIT = 400
export type ActivityStage = 'test' | 'explain' | undefined

export function QuestionActivity({ activity, prediction, stage, onPrediction, onStage, onExplain }: {
  activity: WorksheetActivity
  prediction: string
  stage: ActivityStage
  onPrediction: (value: string) => void
  onStage: (stage: ActivityStage) => void
  onExplain: () => void
}) {
  const nextHeading = useRef<HTMLHeadingElement>(null)
  const advance = useRef(false)
  useLayoutEffect(() => {
    if (advance.current) {
      advance.current = false
      nextHeading.current?.focus()
    }
  }, [stage])

  function step(next: ActivityStage) {
    advance.current = true
    onStage(next)
  }

  return <aside className="thinking-lab activity-lab" aria-labelledby="thinking-lab-title">
    <div className="lab-title">
      <span className="lab-emblem"><FlaskConical size={21} aria-hidden="true" /></span>
      <div><h2 id="thinking-lab-title" tabIndex={-1}>Thinking activity</h2><p>Predict, try it, and explain.</p></div>
    </div>
    <section className="activity-step">
      <h3>Predict</h3>
      <label className="field-label" htmlFor="student-prediction">{activity.predict}</label>
      <textarea id="student-prediction" value={prediction} rows={2} maxLength={PREDICTION_LIMIT}
        placeholder="I think…" onChange={event => onPrediction(event.currentTarget.value)} />
      {!stage && <button type="button" className="secondary small" disabled={!prediction.trim()} onClick={() => step('test')}>
        Show the activity <MoveRight size={15} aria-hidden="true" />
      </button>}
    </section>
    {stage && <section className="activity-step activity-reveal">
      <h3 ref={stage === 'test' ? nextHeading : undefined} tabIndex={-1}>Try it</h3>
      <p>{activity.test}</p>
      {stage !== 'explain' && <button type="button" className="secondary small" onClick={() => step('explain')}>
        I tried it <MoveRight size={15} aria-hidden="true" />
      </button>}
    </section>}
    {stage === 'explain' && <section className="activity-step activity-reveal">
      <h3 ref={nextHeading} tabIndex={-1}>Explain</h3>
      <p>{activity.explain}</p>
      <button type="button" className="link-button" onClick={onExplain}>Write what you noticed <MoveRight size={15} aria-hidden="true" /></button>
    </section>}
  </aside>
}
