import { Moon, RotateCcw, Settings, Sun } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { BackupImport } from '../country-notes'
import type { Theme } from '../theme'
import { BackupControls } from './BackupControls'
import './OptionsMenu.css'

type OptionsMenuProps = {
  storageControls: ReactNode
  storageReady: boolean
  storageBusy: boolean
  theme: Theme
  onThemeChange: (theme: Theme) => void
  solvedCount: number
  quizTotal: number
  clears: number
  onExport: () => Promise<Blob>
  onImport: (file: File) => Promise<Pick<BackupImport, 'imported' | 'skipped'>>
  onResetSolved: () => void
}

const themes = [
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
] as const

export function OptionsMenu({
  storageControls,
  storageReady,
  storageBusy,
  theme,
  onThemeChange,
  solvedCount,
  quizTotal,
  clears,
  onExport,
  onImport,
  onResetSolved,
}: OptionsMenuProps) {
  const panelId = useId()
  const storageHeadingId = useId()
  const themeHeadingId = useId()
  const backupHeadingId = useId()
  const progressHeadingId = useId()
  const [open, setOpen] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const menu = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return

    function closeOutside(event: Event) {
      if (event.target instanceof Node && !menu.current?.contains(event.target)) setOpen(false)
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return

      event.preventDefault()
      setOpen(false)
      toggle.current?.focus({ preventScroll: true })
    }

    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('focusin', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('focusin', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  function resetSolved() {
    const solved = `${solvedCount} solved ${solvedCount === 1 ? 'place' : 'places'}`
    if (!window.confirm(`Reset ${solved}? Your clear count is kept.`)) return

    onResetSolved()
    setAnnouncement('Solved places reset.')
    // The reset button is disabled once nothing is solved.
    toggle.current?.focus({ preventScroll: true })
  }

  return (
    <div ref={menu} className="options-menu">
      <button
        ref={toggle}
        type="button"
        className="icon-button options-menu__toggle"
        aria-label="Options"
        aria-expanded={open}
        aria-controls={panelId}
        title="Options"
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true })
          setOpen(!open)
        }}
      >
        <Settings size={17} aria-hidden="true" />
        <span>Options</span>
      </button>
      <div id={panelId} className="options-menu__panel" role="group" aria-label="Options" hidden={!open}>
        <section className="options-menu__section" aria-labelledby={storageHeadingId}>
          <h2 id={storageHeadingId}>Storage</h2>
          {storageControls}
        </section>
        {storageReady && (
          <>
            <section className="options-menu__section" aria-labelledby={themeHeadingId} inert={storageBusy}>
              <h2 id={themeHeadingId}>Theme</h2>
              <div className="options-menu__choices">
                {themes.map(({ value, label, Icon }) => (
                  <button
                    key={value}
                    type="button"
                    className="button button-secondary"
                    aria-pressed={theme === value}
                    onClick={() => onThemeChange(value)}
                  >
                    <Icon size={15} aria-hidden="true" /> {label}
                  </button>
                ))}
              </div>
            </section>
            <section className="options-menu__section" aria-labelledby={backupHeadingId} inert={storageBusy}>
              <h2 id={backupHeadingId}>Backup</h2>
              <BackupControls
                onExport={onExport}
                onImport={onImport}
                onStatusChange={setAnnouncement}
              />
            </section>
            <section className="options-menu__section" aria-labelledby={progressHeadingId} inert={storageBusy}>
              <h2 id={progressHeadingId}>Quiz progress</h2>
              <p>Solved {solvedCount} / {quizTotal} · Clears {clears}</p>
              <button type="button" className="button button-secondary" disabled={solvedCount === 0} onClick={resetSolved}>
                <RotateCcw size={15} aria-hidden="true" /> Reset solved places
              </button>
              <p>Resetting keeps your clear count.</p>
            </section>
          </>
        )}
      </div>
      <p className="options-menu__announcement" role="status">{announcement}</p>
    </div>
  )
}
