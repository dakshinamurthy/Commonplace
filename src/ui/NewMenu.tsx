import { useEffect, useRef, useState } from 'react'
import { routeHash } from './routes'
import { UrlDialog } from './UrlDialog'

// + New (URL notes R-001, D-8): on every screen, a menu with Upload and URL, each its own flow so
// each can be tried and tested alone. Escape or a click outside closes the menu.
export function NewMenu() {
  const [open, setOpen] = useState(false)
  const [urlDialog, setUrlDialog] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  useCloseOnOutside(open, wrap, () => setOpen(false))

  function choose(item: 'upload' | 'url'): void {
    setOpen(false)
    if (item === 'url') return setUrlDialog(true)
    // T-006 gives Upload its own dialog; until then it goes to the Inbox's upload box.
    window.location.hash = routeHash({ screen: 'inbox' })
  }

  return (
    <div className="new-menu" ref={wrap}>
      <button type="button" className="primary" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        + New
      </button>
      {open && <MenuItems onChoose={choose} onClose={() => setOpen(false)} />}
      {urlDialog && <UrlDialog onClose={() => setUrlDialog(false)} />}
    </div>
  )
}

type MenuItemsProps = { onChoose: (item: 'upload' | 'url') => void; onClose: () => void }

function MenuItems({ onChoose, onClose }: MenuItemsProps) {
  const first = useRef<HTMLButtonElement>(null)
  useEffect(() => first.current?.focus(), [])
  return (
    <div role="menu" className="menu" onKeyDown={(event) => event.key === 'Escape' && onClose()}>
      <button type="button" role="menuitem" ref={first} onClick={() => onChoose('upload')}>
        Upload <span className="hint">a screenshot</span>
      </button>
      <button type="button" role="menuitem" onClick={() => onChoose('url')}>
        URL <span className="hint">a page, post or video</span>
      </button>
    </div>
  )
}

function useCloseOnOutside(open: boolean, wrap: React.RefObject<HTMLDivElement>, close: () => void): void {
  useEffect(() => {
    if (!open) return
    const onClick = (event: MouseEvent) => {
      if (!wrap.current?.contains(event.target as Node)) close()
    }
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && close()
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, wrap, close])
}
