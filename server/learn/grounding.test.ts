// The grounding check (ask-collection DoD 1): every kept sentence cites a note that was sent, and
// a lesson, quiz or card left with nothing cited is refused whole.
import { expect, test } from 'vitest'
import { readAnswer, readCourse, readDeck, Ungrounded } from './grounding.ts'

const SENT = ['note-a', 'note-b']
const printed = (output: unknown) => JSON.stringify({ type: 'result', structured_output: output })
const claim = (text: string, notes: number[]) => ({ text, notes })
const lesson = (n: number) => ({ title: `L${n}`, body: [claim('From a.', [1])], quiz: { question: 'Q?', options: ['yes', 'no'], answer: 0, notes: [2] } })
const card = (n: number) => ({ concept: `C${n}`, heading: 'H', scenario: [claim('Scene.', [1])], takeaway: [claim('Rule.', [2])] })

const reason = (work: () => unknown) => {
  try {
    work()
  } catch (error) {
    return error instanceof Ungrounded ? error.reason : 'other'
  }
  return 'none'
}

test('an answer keeps cited sentences, maps numbers to note ids and drops the uncited', () => {
  const sentences = readAnswer(printed({ found: true, sentences: [claim('Cited.', [2, 1, 2]), claim('Invented.', [7]), claim('Bare.', [])] }), SENT)
  expect(sentences).toEqual([{ text: 'Cited.', notes: ['note-b', 'note-a'] }])
})

test('an answer citing only notes never sent is refused', () => {
  expect(reason(() => readAnswer(printed({ found: true, sentences: [claim('Invented.', [3])] }), SENT))).toBe('uncited')
})

test('found: false is "not found", whatever else it holds', () => {
  expect(reason(() => readAnswer(printed({ found: false, sentences: [claim('x', [1])] }), SENT))).toBe('not-found')
})

test('a reply that is not the asked-for JSON is refused', () => {
  expect(reason(() => readAnswer('not json', SENT))).toBe('shape')
})

test('a course has 3 to 5 lessons, each with a cited body and a cited quiz', () => {
  const course = readCourse(printed({ found: true, title: 'T', lessons: [1, 2, 3, 4].map(lesson) }), SENT)
  expect(course.lessons).toHaveLength(4)
  expect(course.lessons[0]!.quiz).toEqual({ question: 'Q?', options: ['yes', 'no'], answer: 0, notes: ['note-b'] })
  expect(reason(() => readCourse(printed({ found: true, title: 'T', lessons: [1, 2].map(lesson) }), SENT))).toBe('shape')
})

test('a quiz whose answer is not one of its options, or that cites nothing sent, refuses the course', () => {
  const badAnswer = { ...lesson(1), quiz: { ...lesson(1).quiz, answer: 5 } }
  const uncited = { ...lesson(1), quiz: { ...lesson(1).quiz, notes: [9] } }
  expect(reason(() => readCourse(printed({ found: true, title: 'T', lessons: [badAnswer, lesson(2), lesson(3)] }), SENT))).toBe('shape')
  expect(reason(() => readCourse(printed({ found: true, title: 'T', lessons: [uncited, lesson(2), lesson(3)] }), SENT))).toBe('uncited')
})

test('a deck has 3 to 8 cards, each with a cited scenario and takeaway', () => {
  expect(readDeck(printed({ found: true, title: 'D', cards: [1, 2, 3].map(card) }), SENT).cards[2]!.takeaway).toEqual([{ text: 'Rule.', notes: ['note-b'] }])
  const uncited = { ...card(1), scenario: [claim('Scene.', [5])] }
  expect(reason(() => readDeck(printed({ found: true, title: 'D', cards: [uncited, card(2), card(3)] }), SENT))).toBe('uncited')
})
