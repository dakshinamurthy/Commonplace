// Security F-5: global caps on heavy work (index jobs; clones, fetches and claude runs), so many
// repos or questions at once queue instead of starving the machine. Work waits for a free slot.
export class Limit {
  private readonly slots: number
  private running = 0
  private readonly waiting: (() => void)[] = []

  constructor(slots: number) {
    this.slots = slots
  }

  async run<T>(work: () => Promise<T>): Promise<T> {
    if (this.running >= this.slots) await new Promise<void>((resolve) => this.waiting.push(resolve))
    else this.running++
    try {
      return await work()
    } finally {
      // The slot passes straight to the next waiter, so `running` never dips and lets a newcomer in.
      const next = this.waiting.shift()
      if (next) next()
      else this.running--
    }
  }
}
