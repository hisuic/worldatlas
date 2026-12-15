import {
  createAppBackup,
  isEmptyNote,
  NoteStorageError,
  parseBackup,
  prepareCountryNote,
  restoreCountryNote,
  type AppBackup,
  type CountryNote,
  type NoteStore,
  type StoredCountryNote,
} from './country-notes'
import { mergeBackupSettings, settingsForBackup, settingsFromBackup, type StudySettings } from './study-settings'

export const deviceFileName = 'world-atlas-backup.json'
export const folderPermission = { mode: 'readwrite' } as const
const fileWriteLock = 'world-atlas-device-file'
const writableOptions: FileSystemCreateWritableOptions & { mode: 'exclusive' } = { mode: 'exclusive' }

export type DeviceFolder = FileSystemDirectoryHandle & {
  queryPermission: (options: typeof folderPermission) => Promise<PermissionState>
  requestPermission: (options: typeof folderPermission) => Promise<PermissionState>
}

type FolderPicker = (options: { id: string } & typeof folderPermission) => Promise<DeviceFolder>
const picker = (window as Window & { showDirectoryPicker?: FolderPicker }).showDirectoryPicker
export const canChooseDeviceFolder = window.isSecureContext && typeof picker === 'function'

export function chooseDeviceFolder() {
  if (!picker) throw new Error('Device folder selection is unavailable.')
  return picker.call(window, { id: 'world-atlas', ...folderPermission })
}

export function isFileError(error: unknown, name: string) {
  return error instanceof DOMException && error.name === name
}

class DeviceFileChanged extends Error {}

export function deviceErrorMessage(error: unknown, fallback: string) {
  if (error instanceof DeviceFileChanged) return 'The data file changed on disk. Reload the folder before saving again.'
  if (error instanceof NoteStorageError && error.reason === 'invalid-backup') {
    return `${deviceFileName} is not a valid World Atlas backup.`
  }
  if (isFileError(error, 'NotAllowedError') || isFileError(error, 'SecurityError')) return 'Allow access to the device folder and try again.'
  if (isFileError(error, 'NotFoundError')) return 'The data file or folder could not be found.'
  return fallback
}

async function writeFile(handle: FileSystemFileHandle, original: File, data: Blob): Promise<File> {
  const stream = await handle.createWritable(writableOptions)
  try {
    await stream.write(data)
    const current = await handle.getFile()
    if (current.lastModified !== original.lastModified || current.size !== original.size) throw new DeviceFileChanged()
    await stream.close()
  } catch (error) {
    await stream.abort().catch(() => {})
    throw error
  }
  return handle.getFile()
}

type DeviceData = { settings: StudySettings; notes: ReadonlyMap<string, StoredCountryNote> }
type DeviceStatus = { settings: StudySettings; busy: boolean; error?: string }

export class DeviceStorage implements NoteStore {
  private data: DeviceData
  private status: DeviceStatus
  private queue: Promise<unknown> = Promise.resolve()
  private pending = 0
  private readonly changes = new EventTarget()

  private constructor(
    readonly folder: DeviceFolder,
    private readonly file: FileSystemFileHandle,
    private revision: File,
    backup: AppBackup,
  ) {
    const settings = settingsFromBackup(backup)
    this.data = { settings, notes: new Map(backup.notes.map((note) => [note.code, note])) }
    this.status = { settings, busy: false }
  }

  static open(folder: DeviceFolder, initialize?: () => Promise<AppBackup>): Promise<DeviceStorage> {
    return navigator.locks.request(fileWriteLock, async () => {
      const handle = await folder.getFileHandle(deviceFileName, { create: initialize !== undefined })
      const file = await handle.getFile()
      if (file.size === 0 && initialize) {
        const backup = await initialize()
        const data = createAppBackup(settingsForBackup(settingsFromBackup(backup)), backup.notes)
        const revision = await writeFile(handle, file, data)
        return new DeviceStorage(folder, handle, revision, backup)
      }
      return new DeviceStorage(folder, handle, file, parseBackup(await file.text()))
    })
  }

  getSnapshot = () => this.status

  subscribe = (listener: () => void) => {
    this.changes.addEventListener('status', listener)
    return () => this.changes.removeEventListener('status', listener)
  }

  subscribeToNoteChanges = (listener: () => void) => {
    this.changes.addEventListener('notes', listener)
    return () => this.changes.removeEventListener('notes', listener)
  }

  listNotedPlaces = async () => [...this.data.notes.keys()]

  getCountryNote = async (code: string) => {
    const note = this.data.notes.get(code)
    return note && restoreCountryNote(note)
  }

  saveCountryNote = async (draft: CountryNote) => {
    const note = await prepareCountryNote(draft)
    await this.change((data) => {
      const notes = new Map(data.notes)
      if (isEmptyNote(note)) notes.delete(note.code)
      else notes.set(note.code, note)
      return { ...data, notes }
    })
  }

  updateSettings(update: (settings: StudySettings) => StudySettings) {
    return this.change((data) => ({ ...data, settings: update(data.settings) }))
  }

  backup(): AppBackup {
    return { ...settingsForBackup(this.data.settings), notes: [...this.data.notes.values()] }
  }

  exportBackup() {
    return createAppBackup(settingsForBackup(this.data.settings), this.data.notes.values())
  }

  async importBackup(file: File, quizCodes: readonly string[]) {
    const backup = parseBackup(await file.text())
    let imported = 0
    await this.change((data) => {
      const notes = new Map(data.notes)
      for (const note of backup.notes) {
        if (notes.has(note.code)) continue
        notes.set(note.code, note)
        imported++
      }
      return {
        notes: imported > 0 ? notes : data.notes,
        settings: mergeBackupSettings(data.settings, backup, quizCodes),
      }
    })
    return { imported, skipped: backup.notes.length - imported }
  }

  private setStatus(update: Partial<DeviceStatus>) {
    this.status = { ...this.status, ...update }
    this.changes.dispatchEvent(new Event('status'))
  }

  private change(update: (current: DeviceData) => DeviceData): Promise<StudySettings> {
    this.pending++
    this.setStatus({ busy: true, error: undefined })
    const change = this.queue.then(async () => {
      const previous = this.data
      const next = update(previous)
      if (next.settings === previous.settings && next.notes === previous.notes) return next.settings

      const blob = createAppBackup(settingsForBackup(next.settings), next.notes.values())
      await navigator.locks.request(fileWriteLock, async () => {
        this.revision = await writeFile(this.file, this.revision, blob)
      })
      this.data = next
      this.setStatus({ settings: next.settings, error: undefined })
      if (next.notes !== previous.notes) this.changes.dispatchEvent(new Event('notes'))
      return next.settings
    }).catch((error: unknown) => {
      this.setStatus({ error: deviceErrorMessage(error, 'Could not save to the device folder. Try again.') })
      throw error
    }).finally(() => {
      this.pending--
      this.setStatus({ busy: this.pending > 0 })
    })
    this.queue = change.catch(() => {})
    return change
  }
}
