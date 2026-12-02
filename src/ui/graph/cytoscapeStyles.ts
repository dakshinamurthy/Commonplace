// Cytoscape's own stylesheet id: the library adds `<style id="...">` (one rule, `position: relative`
// on its container) unless an element with this id is already in the page.
const STYLESHEET_ID = '__________cytoscape_stylesheet'

// `style-src 'self'` forbids that inline <style>, so the page claims the id first and `app.css`
// carries the same rule. The CSP stays as it is (M-2); Cytoscape finds its stylesheet "present".
export function keepCytoscapeStyleOutOfTheDocument(doc: Document): void {
  if (doc.getElementById(STYLESHEET_ID)) return
  const marker = doc.createElement('meta')
  marker.id = STYLESHEET_ID
  marker.name = 'cytoscape-stylesheet-placeholder'
  doc.head.append(marker)
}
