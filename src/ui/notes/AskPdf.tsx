import { type FormEvent, useState } from 'react'
import { type Answer, askAboutPdf, type Part } from '../../pdf'
import { logFailure } from '../logFailure'

type Asked = { status: 'idle' } | { status: 'asking' } | { status: 'error' } | { status: 'answered'; answer: Answer }

// Ask Claude about this PDF (prototype v1): only the parts that match the question go to Claude,
// never the file. The answer names the parts it used; those are highlighted and linked. Claude's
// answer is untrusted text, rendered as text.
export function AskPdf({ noteId, parts, onAnswer }: { noteId: string; parts: Part[]; onAnswer: (cited: number[]) => void }) {
  const [question, setQuestion] = useState('')
  const [asked, setAsked] = useState<Asked>({ status: 'idle' })
  const ask = async (event: FormEvent) => {
    event.preventDefault()
    setAsked({ status: 'asking' })
    try {
      const answer = await askAboutPdf(noteId, question.trim())
      setAsked({ status: 'answered', answer })
      onAnswer(answer.parts)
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
      {asked.status === 'asking' && <p role="status">Asking Claude…</p>}
      {asked.status === 'error' && <p role="alert">Claude could not answer. Please try again.</p>}
      {asked.status === 'answered' && <AnswerView answer={asked.answer} parts={parts} />}
    </section>
  )
}

function AnswerView({ answer, parts }: { answer: Answer; parts: Part[] }) {
  return (
    <div className="pdf-answer" aria-label="Claude's answer">
      <p>{answer.answer}</p>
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
