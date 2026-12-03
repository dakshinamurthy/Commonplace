import { useEffect, useRef, useState } from 'react'
import { HeaderMenu } from './HeaderMenu'
import { Icon } from './Icon'
import { UploadDialog } from './UploadDialog'
import { UrlDialog } from './UrlDialog'

// + (URL notes R-001, D-8; named "New" for screen readers): on every screen, a menu with Upload and
// URL (icons since 2026-12-03, named in their tooltips), each its own flow so each can be tried and tested alone.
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
      <button type="button" role="menuitem" className="icon-button" ref={first} aria-label="Upload a screenshot" title="Upload a screenshot" onClick={() => onChoose('upload')}>
        <Icon name="upload" />
      </button>
      <button type="button" role="menuitem" className="icon-button" aria-label="URL: a page, post or video" title="URL: a page, post or video" onClick={() => onChoose('url')}>
        <Icon name="link" />
      </button>
    </div>
  )
}
