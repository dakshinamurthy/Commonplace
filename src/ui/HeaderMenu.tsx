import { type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from 'react'
import { Icon, type IconName } from './Icon'

type HeaderMenuProps = { icon: IconName; label: string; primary?: boolean; children: (close: () => void) => ReactNode }

// One control for the title row (+ and Settings, 2026-12-03): an icon button that drops a panel
// down under it. Escape or a click outside closes it (so opening the other one closes this one),
// and Escape puts focus back on the button so keyboard users keep their place.
export function HeaderMenu({ icon, label, primary = false, children }: HeaderMenuProps) {
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => setOpen(false), [])
  useCloseOnOutside(open, wrap, button, close)
  return (
    <div className="header-menu" ref={wrap}>
      <button type="button" ref={button} className={primary ? 'icon-button primary' : 'icon-button'} aria-label={label} title={label} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name={icon} />
      </button>
      {open && <div className="header-menu-panel">{children(close)}</div>}
    </div>
  )
}

function useCloseOnOutside(open: boolean, wrap: RefObject<HTMLDivElement>, button: RefObject<HTMLButtonElement>, close: () => void): void {
  useEffect(() => {
    if (!open) return
    const onClick = (event: MouseEvent) => {
      if (!wrap.current?.contains(event.target as Node)) close()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      close()
      button.current?.focus()
    }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, wrap, button, close])
}
