import { type FormEvent, useState } from 'react'
import { type Answer, askAboutPdf, type Part } from '../../pdf'
import { logFailure } from '../logFailure'

export type Asked = { status: 'idle' } | { status: 'asking' } | { status: 'error' } | { status: 'answered'; result: Answer }
type Answered = Extract<Answer, { kind: 'answered' }>

// Ask Claude about this PDF (prototype v1): only the parts that match the question go to Claude,
// never the file, and none when nothing matches. The answer names the parts it used; those are
// highlighted and linked. Claude's answer is untrusted text, rendered as text.
export function AskPdf({ noteId, parts, onAnswer }: { noteId: string; parts: Part[]; onAnswer: (cited: number[]) => void }) {
  const [question, setQuestion] = useState('')
  const [asked, setAsked] = useState<Asked>({ status: 'idle' })
  const ask = async (event: FormEvent) => {
    event.preventDefault()
    setAsked({ status: 'asking' })
    try {
      const result = await askAboutPdf(noteId, question.trim())
      setAsked({ status: 'answered', result })
      onAnswer(result.kind === 'answered' ? result.parts : [])
    } catch (failure) {
      logFailure('Could not ask Claude about the PDF.', failure)
      setAsked({ status: 'error' })
    }
  }
  return (
    <section className="box pdf-ask" aria-labelledby="pdf-ask-title">
      <h3 id="pdf-ask-title">Ask Claude about this PDF</h3>
      <p className="hint">Claude gets only the parts that match your question, never the file.</p>
      <form onSubmit={(event) => void ask(event)}>
        <textarea aria-label="Question" rows={2} maxLength={1000} value={question} onChange={(event) => setQuestion(event.target.value)} />
        <button type="submit" className="primary" disabled={!question.trim() || asked.status === 'asking'}>
          Ask
        </button>
      </form>
      <AskedView asked={asked} parts={parts} />
    </section>
  )
}

// The card's result for each state; exported so its markup can be tested (TC-031).
export function AskedView({ asked, parts }: { asked: Asked; parts: Part[] }) {
  if (asked.status === 'asking') return <p role="status">Asking Claude…</p>
  if (asked.status === 'error') return <p role="alert">Claude could not answer. Please try again.</p>
  if (asked.status !== 'answered') return null
  return asked.result.kind === 'no-match' ? <NoMatch /> : <AnswerView answer={asked.result} parts={parts} />
}

function NoMatch() {
  return <p className="pdf-no-match">No part of this PDF matches your question</p>
}

// Labelled as Claude's, with how many parts it was sent, so it isn't taken as the PDF's own words
// (security F-10, LLM09).
function AnswerView({ answer, parts }: { answer: Answered; parts: Part[] }) {
  const sent = answer.sent.length
  return (
    <div className="pdf-answer" aria-label="Claude's answer">
      <p className="hint">Claude&apos;s answer, from your PDF&apos;s parts; check the parts</p>
      <p>{answer.answer}</p>
      <p className="hint">
        Sent {sent} {sent === 1 ? 'part' : 'parts'}
      </p>
      {answer.parts.length > 0 && (
        <p className="hint">
          From:{' '}
          {answer.parts.map((index, at) => (
            <span key={index}>
              {at > 0 && ' · '}
              <button type="button" className="link-button" onClick={() => document.getElementById(`pdf-part-${index}`)?.scrollIntoView()}>
                {parts[index]?.headings.join(' › ') || `Part ${index + 1}`}
              </button>
            </span>
          ))}
        </p>
      )}
    </div>
  )
}
