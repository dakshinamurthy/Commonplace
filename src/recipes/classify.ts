import type { Pipeline, Step } from './pipeline'

// Run safety (spec R-011, technical-design.md D-8, ADR 0011): a pipe whose words log in, submit,
// upload, post, send, pay or change anything waits for Allow once, whatever Claude Code marked it.
// Each word with the forms a step's sentence uses ("Uploads the resume", "Booking the flight").
const CHANGING: Record<string, string[]> = {
  'log in': ['log in', 'logs in', 'logging in', 'logged in', 'log into', 'login'],
  'sign in': ['sign in', 'signs in', 'signing in', 'signed in', 'sign into', 'signin'],
  submit: ['submit', 'submits', 'submitting', 'submitted'],
  upload: ['upload', 'uploads', 'uploading', 'uploaded'],
  post: ['post', 'posts', 'posting', 'posted'],
  publish: ['publish', 'publishes', 'publishing', 'published'],
  apply: ['apply', 'applies', 'applying', 'applied'],
  send: ['send', 'sends', 'sending', 'sent'],
  email: ['email', 'emails', 'emailing', 'emailed'],
  message: ['message', 'messages', 'messaging', 'messaged'],
  buy: ['buy', 'buys', 'buying', 'bought'],
  purchase: ['purchase', 'purchases', 'purchasing', 'purchased'],
  'sign up': ['sign up', 'signs up', 'signing up', 'signed up', 'signup'],
  register: ['register', 'registers', 'registering', 'registered'],
  pay: ['pay', 'pays', 'paying', 'paid'],
  book: ['book', 'books', 'booking', 'booked'],
  order: ['order', 'orders', 'ordering', 'ordered'],
  delete: ['delete', 'deletes', 'deleting', 'deleted'],
  remove: ['remove', 'removes', 'removing', 'removed'],
  update: ['update', 'updates', 'updating', 'updated'],
  change: ['change', 'changes', 'changing', 'changed'],
  edit: ['edit', 'edits', 'editing', 'edited'],
  add: ['add', 'adds', 'adding', 'added'],
  renew: ['renew', 'renews', 'renewing', 'renewed'],
  cancel: ['cancel', 'cancels', 'cancelling', 'canceling', 'cancelled', 'canceled'],
  follow: ['follow', 'follows', 'following', 'followed'],
  connect: ['connect', 'connects', 'connecting', 'connected'],
  comment: ['comment', 'comments', 'commenting', 'commented'],
  reply: ['reply', 'replies', 'replying', 'replied'],
  accept: ['accept', 'accepts', 'accepting', 'accepted'],
  confirm: ['confirm', 'confirms', 'confirming', 'confirmed'],
  // Added after review R-6. No -ed forms: "saved jobs", "shared folder", "filled roles" and
  // "created date" name things a step reads, and a reading recipe must not ask (C-3).
  fill: ['fill', 'fills', 'filling'],
  click: ['click', 'clicks', 'clicking'],
  save: ['save', 'saves', 'saving'],
  share: ['share', 'shares', 'sharing'],
  create: ['create', 'creates', 'creating'],
  enter: ['enter', 'enters', 'entering'],
  transfer: ['transfer', 'transfers', 'transferring'],
}

// These -s forms are also plural nouns ("the AI posts", "books due", "latest updates"). They count
// only as a verb with an object after them ("Posts it", "Emails your resume"); the base and -ing/-ed
// forms always count. Build T-003 narrowed D-8 this way so reading recipes don't all ask.
const NOUN_PLURALS = new Set(['posts', 'emails', 'messages', 'books', 'orders', 'updates', 'changes', 'edits', 'comments', 'follows', 'clicks', 'shares', 'transfers'])
const OBJECT_WORDS = /^\s+(the|a|an|your|my|it|them|this|that|these|those|each|every|all|any|his|her|their|our)\b/i
// A changing word right before one of these names a thing to read, not an action ("comment
// counts", "order number", "post titles"). Words a user writes into ("comment box", "email field")
// are not here, so those still ask. Build T-004 narrowed D-8 this way after GD-002's eval run.
const NAMED_THING = /^\s+(counts?|numbers?|titles?|threads?|history|status|dates?|rates?|prices?|windows?|tips|fees?)\b/i
// Joined by a hyphen ("time-saving", "click-through") the word describes something; it isn't the
// action (review D-3).
const HYPHENED_BEFORE = /-$/
const HYPHENED_AFTER = /^-/
// "Create a ranked summary" makes the step's answer, not something on a site (review D-3).
const MAKES_ANSWER = /^\s+(?:(?:a|an|the)\s+)?(?:[\w-]+\s+){0,2}(summary|list|report|table|comparison|shortlist|overview)\b/i
// A noun-capable word counted ("each post", "these updates") or owning something ("the post and its
// thread") names a thing to read, unless it goes somewhere ("each post on LinkedIn"). Words that
// usually lead into a verb ("each week the bot will post") break the count. Drafting ("write a
// LinkedIn post") still asks: T-004 kept it, since a draft and posting can't be told apart. Narrowed
// in evals after GD-002's runs, with the user's yes (2026-12-05, "Yes, both").
const NOUN_CAPABLE = new Set([...NOUN_PLURALS, 'post', 'email', 'message', 'book', 'order', 'update', 'change', 'edit', 'comment', 'reply', 'replies', 'click', 'share', 'transfer'])
const COUNTED_BEFORE = /\b(each|every|these|those)\s+(?:(?!(?:to|will|then|and|or|can|should|must|would|may|shall)\b)[\w'’-]+\s+){0,3}$/i
const OWNING_AFTER = /^\s+and\s+(its|their)\b/i
const GOES_SOMEWHERE = /^\s+(on|to|into)\b/i
// Common phrases that use a changing word without changing anything.
const HARMLESS = /\b(in order to|the following|as follows)\b/gi

const FORMS = Object.values(CHANGING).flat().sort((a, b) => b.length - a.length)
const PATTERN = new RegExp(`\\b(${FORMS.map((form) => form.replace(/ /g, '\\s+')).join('|')})\\b`, 'gi')

// The first changing word in a step's label and sentence, as written, or undefined.
export function changingWord(step: Pick<Step, 'verb' | 'does'>): string | undefined {
  const text = `${step.verb}. ${step.does}`.replace(HARMLESS, (phrase) => ' '.repeat(phrase.length))
  for (const match of text.matchAll(PATTERN)) {
    const word = match[0].toLowerCase().replace(/\s+/g, ' ')
    const before = text.slice(0, match.index)
    const after = text.slice(match.index + match[0].length)
    if (!isNoun(word, before, after)) return word
  }
  return undefined
}

function isNoun(word: string, before: string, after: string): boolean {
  if (describesThing(word, before, after)) return true
  // An object after it makes it the verb: "every morning email the team" (review R-6).
  const counted = COUNTED_BEFORE.test(before) && !OBJECT_WORDS.test(after)
  if (NOUN_CAPABLE.has(word) && !GOES_SOMEWHERE.test(after) && (counted || OWNING_AFTER.test(after))) return true
  return NOUN_PLURALS.has(word) && !OBJECT_WORDS.test(after)
}

// The word names or describes something to read: "comment counts", "time-saving", "create a summary".
function describesThing(word: string, before: string, after: string): boolean {
  if (NAMED_THING.test(after) || HYPHENED_BEFORE.test(before) || HYPHENED_AFTER.test(after)) return true
  return word.startsWith('creat') && MAKES_ANSWER.test(after)
}

// Raises every automatic pipe with a changing word to `asks`, recording the word in `raisedBy` so
// Allow once can say why (D-25). Never lowers a kind; leaves `you` and `prompt` pipes alone (a prompt
// pipe has no tools to change anything with, D-6). `raisedBy` is always
// recomputed from the text, so a value sent by Claude Code or the browser is never shown.
export function classifyKinds(pipeline: Pipeline): Pipeline {
  return { ...pipeline, steps: pipeline.steps.map(classifyStep) }
}

function classifyStep({ raisedBy, ...step }: Step): Step {
  if (step.kind === 'you' || step.kind === 'prompt') return step
  const word = changingWord(step)
  if (step.kind === 'automatic') return word ? { ...step, kind: 'asks', raisedBy: word } : step
  return raisedBy && word ? { ...step, raisedBy: word } : step
}
