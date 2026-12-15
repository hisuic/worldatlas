import { Download, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { NoteStorageError, type BackupImport } from '../country-notes'
import './BackupControls.css'

type BackupControlsProps = {
  onExport: () => Promise<Blob>
  onImport: (file: File) => Promise<Pick<BackupImport, 'imported' | 'skipped'>>
  // The status is announced outside the menu, which can close while a backup runs.
  onStatusChange: (status: string) => void
}

type Notice = { message: string; error?: boolean }

function downloadBackup(backup: Blob) {
  const url = URL.createObjectURL(backup)
  const link = document.createElement('a')
  link.href = url
  link.download = 'world-atlas-backup.json'
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function BackupControls({ onExport, onImport, onStatusChange }: BackupControlsProps) {
  const [operation, setOperation] = useState<'import' | 'export' | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const status = operation === 'import' ? 'Importing data…' : operation === 'export' ? 'Exporting data…' : notice?.message

  useEffect(() => {
    onStatusChange(status ?? '')
  }, [status, onStatusChange])

  async function importBackup(file: File) {
    if (operation) return

    setOperation('import')
    setNotice(null)
    try {
      const result = await onImport(file)
      const added = `${result.imported} ${result.imported === 1 ? 'note' : 'notes'} added`
      const kept = `${result.skipped} existing ${result.skipped === 1 ? 'note' : 'notes'} kept`
      setNotice({ message: `Data imported. ${added}, ${kept}.` })
    } catch (error) {
      const invalid = error instanceof NoteStorageError && error.reason === 'invalid-backup'
      setNotice({ message: invalid ? 'Choose a valid World Atlas backup file.' : 'Could not import your data.', error: true })
    } finally {
      setOperation(null)
    }
  }

  async function exportBackup() {
    if (operation) return

    setOperation('export')
    setNotice(null)
    try {
      downloadBackup(await onExport())
      setNotice({ message: 'Backup file downloaded.' })
    } catch {
      setNotice({ message: 'Could not export your data.', error: true })
    } finally {
      setOperation(null)
    }
  }

  return (
    <>
      <div className="backup-controls__actions">
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) void importBackup(file)
          }}
        />
        <button type="button" className="button button-secondary" disabled={Boolean(operation)} onClick={() => fileInput.current?.click()}>
          <Upload size={15} aria-hidden="true" /> Import data
        </button>
        <button type="button" className="button button-secondary" disabled={Boolean(operation)} onClick={exportBackup}>
          <Download size={15} aria-hidden="true" /> Export data
        </button>
      </div>
      <p>Backups include notes, images, quiz progress, and your theme. Import keeps existing notes.</p>
      {status && (
        <p className={notice?.error ? 'backup-controls__error' : 'backup-controls__status'} aria-hidden="true">{status}</p>
      )}
    </>
  )
}
