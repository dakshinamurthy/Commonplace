import { useEffect, useRef, useState } from 'react'
import { HeaderMenu } from './HeaderMenu'
import { Icon } from './Icon'
import { InstagramDialog } from './InstagramDialog'
import { requestAddFolder } from './SyncFolder'
import { UploadDialog } from './UploadDialog'
import { RecipeDialog } from './recipes/RecipeDialog'
import { FollowRepoDialog } from './repos/FollowRepoDialog'
import { UrlDialog } from './UrlDialog'

// + (URL notes R-001, D-8; named "New" for screen readers): on every screen, a menu with Upload,
// URL, Folder (folder watch), Saved on Instagram (instagram-import R-001), Recipe and Repo (issue #33) as a drop-down list, one row each with an icon and its name (2026-12-03), each its own flow so each can be tried and tested alone.
type Item = 'upload' | 'url' | 'instagram' | 'recipe' | 'repo'

export function NewMenu() {
  const [dialog, setDialog] = useState<Item>()
  return (
    <>
      <HeaderMenu icon="plus" label="New" primary>
        {(close) => (
          <MenuItems
            onChoose={(item) => {
              close()
              setDialog(item)
            }}
            onAddFolder={() => {
              requestAddFolder()
              close()
            }}
          />
        )}
      </HeaderMenu>
      {dialog === 'upload' && <UploadDialog onClose={() => setDialog(undefined)} />}
      {dialog === 'url' && <UrlDialog onClose={() => setDialog(undefined)} />}
      {dialog === 'instagram' && <InstagramDialog onClose={() => setDialog(undefined)} />}
      {dialog === 'recipe' && <RecipeDialog onClose={() => setDialog(undefined)} />}
      {dialog === 'repo' && <FollowRepoDialog onClose={() => setDialog(undefined)} />}
    </>
  )
}

function MenuItems({ onChoose, onAddFolder }: { onChoose: (item: Item) => void; onAddFolder: () => void }) {
  const first = useRef<HTMLButtonElement>(null)
  useEffect(() => first.current?.focus(), [])
  return (
    <div role="menu" className="menu">
      <button type="button" role="menuitem" ref={first} title="Upload a screenshot or PDF" onClick={() => onChoose('upload')}>
        <Icon name="upload" /> Upload
      </button>
      <button type="button" role="menuitem" title="URL: a page, post or video" onClick={() => onChoose('url')}>
        <Icon name="link" /> URL
      </button>
      <button type="button" role="menuitem" title="Folder: choose a folder for Sync to read" onClick={onAddFolder}>
        <Icon name="folder" /> Folder
      </button>
      <button type="button" role="menuitem" title="Import saved reels and posts from Instagram's data export" onClick={() => onChoose('instagram')}>
        <Icon name="download" /> Saved on Instagram
      </button>
      <button type="button" role="menuitem" title="Recipe: steps Claude Code runs for you" onClick={() => onChoose('recipe')}>
        <Icon name="repeat" /> Recipe
      </button>
      <button type="button" role="menuitem" title="Repo: follow a public GitHub repo and ask it questions" onClick={() => onChoose('repo')}>
        <Icon name="folder" /> Repo
      </button>
    </div>
  )
}
