import { useEffect, useRef, useState } from 'react'
import { HeaderMenu } from './HeaderMenu'
import { Icon } from './Icon'
import { UploadDialog } from './UploadDialog'
import { UrlDialog } from './UrlDialog'

// + (URL notes R-001, D-8; named "New" for screen readers): on every screen, a menu with Upload and
// URL as a drop-down list, one row each with an icon and its name (2026-12-03), each its own flow so each can be tried and tested alone.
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
      <button type="button" role="menuitem" ref={first} title="Upload a screenshot" onClick={() => onChoose('upload')}>
        <Icon name="upload" /> Upload
      </button>
      <button type="button" role="menuitem" title="URL: a page, post or video" onClick={() => onChoose('url')}>
        <Icon name="link" /> URL
      </button>
    </div>
  )
}
