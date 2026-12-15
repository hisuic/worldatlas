import { FolderOpen } from 'lucide-react'
import { canChooseDeviceFolder, deviceFileName } from '../device-storage'
import type { useDeviceStorage } from '../use-device-storage'

type StorageControlsProps = {
  storage: ReturnType<typeof useDeviceStorage>
  disabled: boolean
  onChoose: () => void
  onUseBrowser: () => void
}

export function StorageControls({ storage, disabled, onChoose, onUseBrowser }: StorageControlsProps) {
  const { kind, folder, message } = storage
  return (
    <>
      {folder ? (
        <p className="options-menu__storage-path">
          {kind === 'reconnect' && 'Reconnect to '}
          <strong>{folder.name}/{deviceFileName}</strong>
        </p>
      ) : <p>{kind === 'loading' ? 'Checking storage…' : 'Browser storage'}</p>}
      {canChooseDeviceFolder ? (
        <>
          <button type="button" className="button button-secondary" disabled={disabled} onClick={onChoose}>
            <FolderOpen size={15} aria-hidden="true" /> Choose device folder
          </button>
          {folder && (
            <div className="options-menu__choices">
              <button type="button" className="button button-secondary" disabled={disabled} onClick={storage.reopen}>
                {kind === 'reconnect' ? 'Reconnect folder' : 'Reload folder'}
              </button>
              <button type="button" className="button button-secondary" disabled={disabled} onClick={onUseBrowser}>
                Use browser storage
              </button>
            </div>
          )}
          {kind === 'browser' && <p>Open a folder’s data file or copy your current data into an empty folder.</p>}
        </>
      ) : <p>Use a browser with folder access to save directly to your device, or export a backup below.</p>}
      {message && <p role="status" className="answer-incorrect">{message}</p>}
    </>
  )
}
