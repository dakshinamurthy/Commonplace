import { useEffect, useRef, useState } from 'react'
import { HeaderMenu } from './HeaderMenu'
import { UploadDialog } from './UploadDialog'
import { UrlDialog } from './UrlDialog'

// + (URL notes R-001, D-8; named "New" for screen readers): on every screen, a menu with Upload and
// URL, each its own flow so each can be tried and tested alone.
export function NewMenu() {
  const [dialog, setDialog] = useState<'upload' | 'url'>()
  return (
    <>
      <HeaderMenu icon="plus" label="New" primary>
        {(close) => (
          <MenuItems
            onChoose={(item) => {
              close()
              setDialog(item)
            }}
          />
        )}
      </HeaderMenu>
      {dialog === 'upload' && <UploadDialog onClose={() => setDialog(undefined)} />}
      {dialog === 'url' && <UrlDialog onClose={() => setDialog(undefined)} />}
    </>
  )
}

function MenuItems({ onChoose }: { onChoose: (item: 'upload' | 'url') => void }) {
  const first = useRef<HTMLButtonElement>(null)
  useEffect(() => first.current?.focus(), [])
  return (
    <div role="menu" className="menu">
      <button type="button" role="menuitem" ref={first} onClick={() => onChoose('upload')}>
        Upload <span className="hint">a screenshot</span>
      </button>
      <button type="button" role="menuitem" onClick={() => onChoose('url')}>
        URL <span className="hint">a page, post or video</span>
      </button>
    </div>
  )
}
