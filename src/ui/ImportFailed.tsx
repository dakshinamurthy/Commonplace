// Shown in place of the app when the one-time move from the browser fails, so the user is never
// left looking at an empty list. Their notes are still in the browser; reloading tries again.
export function ImportFailed() {
  return (
    <main className="page">
      <h1>Commonplace</h1>
      <section className="box" aria-labelledby="import-failed">
        <h2 id="import-failed">Your notes could not be moved</h2>
        <p role="alert">The notes kept in this browser could not be moved to the store.</p>
        <p>They are still in this browser; nothing was deleted. Check that the store is running (npm run store), then try again.</p>
        <button type="button" className="primary" onClick={() => window.location.reload()}>
          Try again
        </button>
      </section>
    </main>
  )
}
