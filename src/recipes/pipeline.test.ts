import { describe, expect, it } from 'vitest'
import { classifyKinds } from './classify'
import { fieldMessage, parsePipeline, PIPELINE_SCHEMA, type Pipeline, pipelineProblem, STEP_KINDS, type Step } from './pipeline'

const step = { verb: 'read job ads', does: 'Read 10–15 job ads', kind: 'automatic', repeats: true, passes: '15 job ads' }
const good = { title: 'Naukri', summary: 'Every Monday…', schedule: 'Every Monday', inputs: [{ name: 'Target role', question: 'Which role?', kind: 'text' }, { name: 'Resume', question: 'Upload your resume', kind: 'file' }], steps: [step] }

describe('parsePipeline', () => {
  it('accepts the exact shape', () => {
    expect(parsePipeline(good)).toEqual(good)
  })

  it('reads an input saved before kinds existed as a typed answer', () => {
    const old = { ...good, inputs: [{ name: 'Target role', question: 'Which role?' }] }
    expect(parsePipeline(old)?.inputs).toEqual([{ name: 'Target role', question: 'Which role?', kind: 'text' }])
  })

  it('refuses an input of an unknown kind', () => {
    expect(parsePipeline({ ...good, inputs: [{ name: 'Resume', question: 'Upload', kind: 'folder' }] })).toBeUndefined()
  })

  it('drops fields it does not know', () => {
    expect(parsePipeline({ ...good, extra: '<script>' })).toEqual(good)
  })

  it.each([
    ['not an object', 'text'],
    ['no steps', { ...good, steps: [] }],
    ['an unknown kind', { ...good, steps: [{ ...step, kind: 'delete-everything' }] }],
    ['repeats not a boolean', { ...good, steps: [{ ...step, repeats: 'yes' }] }],
    ['a title too long', { ...good, title: 'x'.repeat(301) }],
    ['too many steps', { ...good, steps: Array(13).fill(step) }],
    ['a bad input', { ...good, inputs: [{ name: 1 }] }],
  ])('refuses %s', (_name, value) => {
    expect(parsePipeline(value)).toBeUndefined()
  })
})

const pipe = (verb: string, does: string, kind: Step['kind'] = 'automatic'): Step => ({ verb, does, kind, repeats: false, passes: '' })
const withSteps = (...steps: Step[]): Pipeline => ({ ...(good as Pipeline), steps })
const kinds = (pipeline: Pipeline) => classifyKinds(pipeline).steps.map((s) => [s.kind, s.raisedBy])

// TC-003, TC-SEC-08 (R-011, D-8): a pipe whose words change something always asks first.
describe('TC-003 classifyKinds', () => {
  it.each([
    ['log in', 'Log in to the portal.'], ['logs in', 'Logs in to the portal.'], ['signs in', 'Signs in.'], ['sign in', 'Sign in.'],
    ['submits', 'Submits the form.'], ['submitted', 'Checks it submitted.'], ['uploads', 'Uploads the resume.'], ['post', 'Post it on LinkedIn.'],
    ['publishes', 'Publishes the draft.'], ['applies', 'Applies to the job.'], ['sends', 'Sends a reminder.'], ['emails', 'Emails your resume.'],
    ['messages', 'Messages the recruiter.'], ['buys', 'Buys the ticket.'], ['pays', 'Pays the bill.'], ['booking', 'Booking the cheapest flight.'],
    ['orders', 'Orders the book.'], ['deletes', 'Deletes old posts.'], ['removes', 'Removes the old resume.'], ['updates', 'Updates the headline.'],
    ['changes', 'Changes your headline.'], ['edits', 'Edits the summary.'], ['adds', 'Adds the skills.'], ['renews', 'Renews each book.'],
    ['cancels', 'Cancels the order.'], ['follows', 'Follows the company.'], ['connects', 'Connects with the recruiter.'], ['comment', 'Comment on the latest post.'],
    ['replies', 'Replies to the recruiter.'], ['accepts', 'Accepts the invite.'], ['confirms', 'Confirms the booking.'],
    // Review R-6: the words that were missed.
    ['fill', 'Fill the application form.'], ['clicks', 'Clicks the Apply button.'], ['save', 'Save the draft.'], ['shares', 'Shares the article.'],
    ['creates', 'Creates a new alert.'], ['enter', 'Enter your notice period.'], ['transfers', 'Transfers the balance.'],
  ])('raises an automatic pipe that says "%s"', (word, does) => {
    const [raised] = classifyKinds(withSteps(pipe('do it', does))).steps
    expect(raised?.kind).toBe('asks')
    expect(raised?.raisedBy).toBe(word)
    expect(does.toLowerCase()).toContain(word)
  })

  it('matches whole words only, and nouns like "posts" or "books due" do not count', () => {
    for (const does of ['Reads the notebook.', 'Finds the top AI posts on Hacker News.', 'Lists the books due this week.', 'Reads your emails.', 'Notes the latest updates.', 'Reads the following skills.', 'Sorts them in order to compare.', 'Reads the address.']) {
      expect(kinds(withSteps(pipe('read', does)))).toEqual([['automatic', undefined]])
    }
  })

  // T-004 eval (GD-002): "with their comment counts" made a read-only search ask first.
  it('a changing word naming another thing, like "comment counts" or "order number", does not count', () => {
    for (const does of [
      'Look up Hacker News posts about AI from the past 7 days, with their comment counts and links.',
      'Notes the order number.', 'Reads the post titles.', 'Lists the email threads.', 'Reads your order history.', 'Checks the booking status.',
    ]) {
      expect(kinds(withSteps(pipe('search', does)))).toEqual([['automatic', undefined]])
    }
  })

  // Evals (GD-002, evals-1 and evals-2): reading each post and its thread made a read-only pipe ask.
  it('a counted or owning noun, like "each post" or "the post and its thread", does not count', () => {
    for (const does of [
      'Reads each post and its discussion thread to pull out the main point.',
      'Open the post and its comment thread and note the main points.',
      'Reads every email from the recruiter.', 'Lists these updates for the user.', 'Reads each of those comments and their authors.',
    ]) {
      expect(kinds(withSteps(pipe('read', does)))).toEqual([['automatic', undefined]])
    }
  })

  it('still asks for a counted noun that goes somewhere, or a verb after a counted subject', () => {
    expect(kinds(withSteps(pipe('put out', 'Put each post on LinkedIn.')))).toEqual([['asks', 'post']])
    expect(kinds(withSteps(pipe('go live', 'For each draft, post it on LinkedIn.')))).toEqual([['asks', 'post']])
    expect(kinds(withSteps(pipe('weekly', 'Each week the bot will post the summary.')))).toEqual([['asks', 'post']])
    expect(kinds(withSteps(pipe('mail', 'Then email the title to me.')))).toEqual([['asks', 'email']])
    expect(kinds(withSteps(pipe('reply', 'Reply to each comment and its author.')))).toEqual([['asks', 'reply']])
    // Review R-6: "every morning" counts the morning, not the email.
    expect(kinds(withSteps(pipe('mail', 'Every morning email the team the report.')))).toEqual([['asks', 'email']])
  })

  it('asks for buying, signing up and registering', () => {
    expect(kinds(withSteps(pipe('tickets', 'Purchases the cheapest ticket.')))).toEqual([['asks', 'purchases']])
    expect(kinds(withSteps(pipe('newsletter', 'Sign up for the newsletter.')))).toEqual([['asks', 'sign up']])
    expect(kinds(withSteps(pipe('webinar', 'Registers for the webinar.')))).toEqual([['asks', 'registers']])
  })

  it('still asks when the word is the action, or the thing being written somewhere', () => {
    expect(kinds(withSteps(pipe('write', 'Write a comment in the comment box.')))).toEqual([['asks', 'comment']])
    expect(kinds(withSteps(pipe('write', 'Type it into the email field.')))).toEqual([['asks', 'email']])
    expect(kinds(withSteps(pipe('write', 'Make a post on LinkedIn.')))).toEqual([['asks', 'post']])
    expect(kinds(withSteps(pipe('draft', 'Write a short LinkedIn post.')))).toEqual([['asks', 'post']]) // can't tell a draft from posting
  })

  // Review R-6: the new words' participles and nouns name things a reading step looks at.
  it('reading "saved jobs", "shared folders", click counts or share prices stays automatic', () => {
    const reads = withSteps(
      pipe('list saved jobs', 'Open my saved jobs on Naukri and list them.'),
      pipe('read', 'Reads the shared folder and the filled roles.'),
      pipe('count', 'Counts the clicks and the shares on each article.'),
      pipe('check', 'Checks the created date and the click count.'),
    )
    expect(kinds(reads).map(([kind]) => kind)).toEqual(['automatic', 'automatic', 'automatic', 'automatic'])
  })

  // Review D-3: these read, and asked before this fix. Typing into a search box still asks: a reading
  // pipe has no tool that types.
  it('reading "time-saving tips", share prices or a created summary stays automatic', () => {
    const reads = withSteps(
      pipe('rank', 'Creates a ranked summary of the jobs.'),
      pipe('skills', 'Create a list of skills.'),
      pipe('tips', 'Reads the time-saving tips.'),
      pipe('ctr', 'Counts the click-through rate.'),
      pipe('prices', 'Compares share prices.'),
      pipe('windows', 'Lists transfer windows.'),
      pipe('roles', 'Notes the fill rate of the roles.'),
    )
    expect(kinds(reads).map(([kind]) => kind)).toEqual(Array(7).fill('automatic'))
    expect(kinds(withSteps(pipe('search', 'Enter the keyword in the search box to find jobs.')))).toEqual([['asks', 'enter']])
    expect(kinds(withSteps(pipe('alert', 'Create a job alert on Naukri.')))).toEqual([['asks', 'create']])
  })

  it('never lowers a kind and leaves you-pipes alone', () => {
    expect(kinds(withSteps(pipe('read', 'Reads the ads.', 'asks'), pipe('verify', 'You confirm your email.', 'you')))).toEqual([['asks', undefined], ['you', undefined]])
  })

  it('recomputes raisedBy: a stored reason survives, a forged one does not', () => {
    const raised = classifyKinds(withSteps(pipe('post', 'Post it on LinkedIn.')))
    expect(kinds(raised)).toEqual([['asks', 'post']])
    expect(kinds(withSteps({ ...pipe('read', 'Reads the ads.', 'asks'), raisedBy: 'delete' }))).toEqual([['asks', undefined]])
  })

  // TC-004 (GD-004): a recipe that only reads stays automatic.
  it('TC-004 keeps a read-only recipe automatic', () => {
    const flights = withSteps(pipe('search', 'Looks up flights from Bengaluru to Delhi.'), pipe('pick', 'Picks 3 flights.'), pipe('compare', 'Compares the fares.'), pipe('report', 'Says which is cheapest.'))
    expect(classifyKinds(flights).steps.every((s) => s.kind === 'automatic')).toBe(true)
  })
})

// TC-024 (R-002), TC-SEC-AI-07 (LLM02): the shape limits, and the first bad field named.
describe('TC-024 pipelineProblem', () => {
  it('accepts the limits exactly', () => {
    const max = { ...good, title: 'x'.repeat(300), inputs: Array(8).fill(good.inputs[0]), steps: Array(12).fill(step) }
    expect(pipelineProblem(max)).toBeUndefined()
    expect(parsePipeline(max)).toBeDefined()
  })

  it.each([
    ['pipeline', 'text'],
    ['title', { ...good, title: 'x'.repeat(301) }],
    ['inputs', { ...good, inputs: Array(9).fill(good.inputs[0]) }],
    ['steps', { ...good, steps: Array(13).fill(step) }],
    ['steps', { ...good, steps: [] }],
    ['inputs.0.name', { ...good, inputs: [{ name: 1, question: 'q' }] }],
    ['steps.1.kind', { ...good, steps: [step, { ...step, kind: 'delete' }] }],
    ['steps.0.repeats', { ...good, steps: [{ ...step, repeats: 'yes' }] }],
    ['steps.0.raisedBy', { ...good, steps: [{ ...step, raisedBy: 'x'.repeat(41) }] }],
  ])('names %s', (field, value) => {
    expect(pipelineProblem(value)).toBe(field)
    expect(parsePipeline(value)).toBeUndefined()
  })
})

// UF-009 (R-006): the editor shows why the helper refused an edit, beside the field it named.
describe('fieldMessage', () => {
  const pipeline = {
    title: 'T',
    summary: '',
    schedule: '',
    inputs: [],
    steps: [
      { verb: 'read', does: '', kind: 'automatic', repeats: false, passes: '' },
      { verb: 'x'.repeat(301), does: 'Reads.', kind: 'sometimes', repeats: false, passes: '' },
    ],
  }
  it.each([
    ['steps.0.does', "This can't be empty"],
    ['steps.1.verb', 'This is too long'],
    ['steps.1.kind', "This isn't valid"],
    ['steps', 'A recipe has 1 to 12 pipes'],
    ['steps.9.verb', "This isn't valid"],
  ])('%s → %s', (field, message) => {
    expect(fieldMessage(pipeline, field)).toBe(message)
  })
})

// TC-025 (R-005, D-6, D-27): `prompt` is a fourth kind the user's prompt sets make; Claude Code's
// generator never offers it, the keyword classifier leaves it alone, and only it may run 2000 characters.
describe('TC-025 the prompt kind', () => {
  const promptPipe = (does: string): Step => ({ verb: 'ask', does, kind: 'prompt', repeats: false, passes: '' })
  const withPrompt = (does: string) => ({ title: 'P', summary: '', schedule: '', inputs: [], steps: [promptPipe(does)] })

  it('is a step kind, but not one the generator schema offers', () => {
    expect(STEP_KINDS).toContain('prompt')
    expect(PIPELINE_SCHEMA.properties.steps.items.properties.kind.enum).toEqual(['automatic', 'asks', 'you'])
  })

  it.each(['Post it on LinkedIn.', 'Submit, pay, delete and send everything.'])('classifyKinds leaves a prompt pipe alone: %s', (does) => {
    expect(classifyKinds(withPrompt(does)).steps[0]).toEqual(promptPipe(does))
  })

  it('allows a 2000-character does only on a prompt pipe', () => {
    expect(pipelineProblem(withPrompt('x'.repeat(2000)))).toBeUndefined()
    expect(pipelineProblem(withPrompt('x'.repeat(2001)))).toBe('steps.0.does')
    const automatic = { ...withPrompt('x'.repeat(301)), steps: [{ ...promptPipe('x'.repeat(301)), kind: 'automatic' }] }
    expect(pipelineProblem(automatic)).toBe('steps.0.does')
    expect(pipelineProblem({ ...automatic, steps: [{ ...automatic.steps[0], verb: 'x'.repeat(301), kind: 'prompt' }] })).toBe('steps.0.verb')
  })
})
