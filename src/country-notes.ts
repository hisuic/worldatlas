import { isAtlasPlaceCode } from './atlas'

export type NoteImage = { id: string; name: string; blob: Blob }
export type CountryNote = { code: string; markdown: string; images: NoteImage[] }
export type ThemePreference = 'light' | 'dark' | null
export type NoteStore = {
  listNotedPlaces: () => Promise<string[]>
  getCountryNote: (code: string) => Promise<CountryNote | undefined>
  saveCountryNote: (note: CountryNote) => Promise<void>
  subscribeToNoteChanges: (listener: () => void) => () => void
}

type NoteStorageErrorReason = 'invalid-image-type' | 'image-too-large' | 'invalid-backup'
type NoteImageType = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'
type StoredNoteImage = { id: string; name: string; type: NoteImageType; bytes: ArrayBuffer }
export type StoredCountryNote = { code: string; markdown: string; images: StoredNoteImage[] }
export type BackupSettings = { solvedCountries: string[]; clears?: number; theme?: ThemePreference }
export type AppBackup = BackupSettings & { notes: StoredCountryNote[] }
export type BackupImport = BackupSettings & { imported: number; skipped: number }

export class NoteStorageError extends Error {
  constructor(readonly reason: NoteStorageErrorReason) {
    super(reason)
    this.name = 'NoteStorageError'
  }
}

export const MAX_NOTE_IMAGE_BYTES = 3_000_000

const DATABASE_NAME = 'worldmap-country-notes'
const NOTES_STORE = 'notes'
const PREFERENCES_STORE = 'preferences'
const DEVICE_FOLDER_KEY = 'device-folder'
const LEGACY_BACKUP_FORMAT = 'worldmap-country-notes'
const BACKUP_FORMAT = 'worldmap-backup'
const BACKUP_VERSION = 1
const IMAGE_ID = /^[A-Za-z0-9_-]{1,64}$/
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

let databaseConnection: Promise<IDBDatabase> | undefined
const noteChanges = new EventTarget()

function openNotesDatabase() {
  if (databaseConnection) return databaseConnection

  const connection = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 2)
    let blocked = false

    request.onupgradeneeded = ({ oldVersion }) => {
      if (oldVersion === 0) request.result.createObjectStore(NOTES_STORE, { keyPath: 'code' })
      request.result.createObjectStore(PREFERENCES_STORE)
    }
    request.onerror = () => reject(request.error)
    request.onblocked = () => {
      blocked = true
      reject(new Error('Opening the country notes database was blocked.'))
    }
    request.onsuccess = () => {
      const database = request.result
      if (blocked) {
        database.close()
        return
      }

      function releaseConnection() {
        if (databaseConnection === connection) databaseConnection = undefined
      }

      database.onversionchange = () => {
        database.close()
        releaseConnection()
      }
      database.onclose = releaseConnection
      resolve(database)
    }
  })

  databaseConnection = connection
  void connection.catch(() => {
    if (databaseConnection === connection) databaseConnection = undefined
  })
  return connection
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function transactionFinished(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error ?? new Error('The country notes transaction was aborted.'))
  })
}

export async function readDeviceFolder(): Promise<FileSystemDirectoryHandle | undefined> {
  const database = await openNotesDatabase()
  const store = database.transaction(PREFERENCES_STORE, 'readonly').objectStore(PREFERENCES_STORE)
  return requestResult(store.get(DEVICE_FOLDER_KEY))
}

export async function rememberDeviceFolder(folder?: FileSystemDirectoryHandle): Promise<void> {
  const database = await openNotesDatabase()
  const transaction = database.transaction(PREFERENCES_STORE, 'readwrite')
  const store = transaction.objectStore(PREFERENCES_STORE)
  if (folder) store.put(folder, DEVICE_FOLDER_KEY)
  else store.delete(DEVICE_FOLDER_KEY)
  await transactionFinished(transaction)
}

export function isEmptyNote(note: CountryNote | StoredCountryNote) {
  return !note.markdown.trim() && note.images.length === 0
}

// Calls the listener after notes are saved, deleted or imported in this page.
export function subscribeToNoteChanges(listener: () => void) {
  noteChanges.addEventListener('change', listener)
  return () => noteChanges.removeEventListener('change', listener)
}

// Empty notes are deleted, so every stored note has content.
export async function listNotedPlaces(): Promise<string[]> {
  const database = await openNotesDatabase()
  const store = database.transaction(NOTES_STORE, 'readonly').objectStore(NOTES_STORE)
  const codes = await requestResult(store.getAllKeys())
  return codes.filter((code): code is string => typeof code === 'string')
}

export async function getCountryNote(code: string): Promise<CountryNote | undefined> {
  const database = await openNotesDatabase()
  const store = database.transaction(NOTES_STORE, 'readonly').objectStore(NOTES_STORE)
  const note = await requestResult<StoredCountryNote | undefined>(store.get(code))
  return note && restoreCountryNote(note)
}

export function restoreCountryNote(note: StoredCountryNote): CountryNote {
  return {
    code: note.code,
    markdown: note.markdown,
    images: note.images.map(({ id, name, type, bytes }) => ({ id, name, blob: new Blob([bytes], { type }) })),
  }
}

export async function prepareCountryNote({ code, markdown, images }: CountryNote): Promise<StoredCountryNote> {
  if (!isAtlasPlaceCode(code)) throw new TypeError('Invalid atlas place code.')

  // WebKit can reject Blob values in IndexedDB, including Blobs created in memory.
  // Keeping the bytes in the note record preserves atomic writes on those browsers.
  const note: StoredCountryNote = { code, markdown, images: [] }
  const imageIds = new Set<string>()
  for (const { id, name, blob } of images) {
    if (!IMAGE_ID.test(id) || imageIds.has(id)) throw new TypeError('Invalid attachment ID.')
    if (blob.size > MAX_NOTE_IMAGE_BYTES) throw new NoteStorageError('image-too-large')
    const bytes = await blob.arrayBuffer()
    const type = detectImageType(new Uint8Array(bytes))
    if (!type) throw new NoteStorageError('invalid-image-type')
    note.images.push({ id, name, type, bytes })
    imageIds.add(id)
  }

  return note
}

export async function saveCountryNote(draft: CountryNote): Promise<void> {
  const note = await prepareCountryNote(draft)
  const database = await openNotesDatabase()
  const transaction = database.transaction(NOTES_STORE, 'readwrite')
  const store = transaction.objectStore(NOTES_STORE)

  if (isEmptyNote(note)) {
    store.delete(note.code)
  } else {
    store.put(note)
  }
  await transactionFinished(transaction)
  noteChanges.dispatchEvent(new Event('change'))
}

export const browserNotes: NoteStore = {
  getCountryNote,
  listNotedPlaces,
  saveCountryNote,
  subscribeToNoteChanges,
}

function detectImageType(bytes: Uint8Array): NoteImageType | undefined {
  const header = String.fromCharCode(...bytes.subarray(0, 16))
  if (header.startsWith('\xff\xd8\xff')) return 'image/jpeg'
  if (header.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png'
  if (header.startsWith('GIF87a') || header.startsWith('GIF89a')) return 'image/gif'
  if (header.startsWith('RIFF') && ['WEBPVP8 ', 'WEBPVP8L', 'WEBPVP8X'].some(tag => header.startsWith(tag, 8))) {
    return 'image/webp'
  }
}

export async function createNoteImage(file: File): Promise<NoteImage> {
  if (file.size > MAX_NOTE_IMAGE_BYTES) throw new NoteStorageError('image-too-large')

  const header = new Uint8Array(await file.slice(0, 16).arrayBuffer())
  const type = detectImageType(header)
  if (!type) throw new NoteStorageError('invalid-image-type')

  const id = crypto.randomUUID()
  return { id, name: file.name || id, blob: file.slice(0, file.size, type) }
}

function encodeImage({ id, name, type, bytes: buffer }: StoredNoteImage) {
  const bytes = new Uint8Array(buffer)
  const parts = []
  // A multiple of three keeps padding at the end of the encoded image.
  const chunkSize = 24_576
  for (let start = 0; start < bytes.length; start += chunkSize) {
    parts.push(btoa(String.fromCharCode(...bytes.subarray(start, start + chunkSize))))
  }
  return { id, name, type, data: parts.join('') }
}

export async function readBrowserNotes(): Promise<StoredCountryNote[]> {
  const database = await openNotesDatabase()
  const store = database.transaction(NOTES_STORE, 'readonly').objectStore(NOTES_STORE)
  return requestResult(store.getAll())
}

export function createAppBackup({ solvedCountries, clears, theme }: Required<BackupSettings>, notes: Iterable<StoredCountryNote>): Blob {
  const header = JSON.stringify({
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    solvedCountries: [...new Set(solvedCountries.filter(isAtlasPlaceCode))].sort(),
    clears,
    theme,
  }, null, 2)
  const parts: BlobPart[] = [header.slice(0, -2), ',\n  "notes": [']
  const ordered = [...notes].sort((a, b) => a.code.localeCompare(b.code, 'en'))

  for (const [index, { code, markdown, images }] of ordered.entries()) {
    parts.push(index === 0 ? '\n    ' : ',\n    ')
    parts.push(new Blob([JSON.stringify({ code, markdown, images: images.map(encodeImage) })]))
  }

  parts.push(ordered.length === 0 ? ']\n}\n' : '\n  ]\n}\n')
  return new Blob(parts, { type: 'application/json' })
}

export async function exportAppBackup(settings: Required<BackupSettings>): Promise<Blob> {
  return createAppBackup(settings, await readBrowserNotes())
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isClearCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function decodeImage(value: unknown): StoredNoteImage {
  if (!isObject(value)) throw new NoteStorageError('invalid-backup')
  const { id, name, type, data } = value
  if (typeof id !== 'string' || !IMAGE_ID.test(id) || typeof name !== 'string' ||
      typeof data !== 'string' || data.length > Math.ceil(MAX_NOTE_IMAGE_BYTES / 3) * 4 ||
      data.length % 4 !== 0 || !BASE64.test(data)) {
    throw new NoteStorageError('invalid-backup')
  }

  const content = atob(data)
  if (content.length > MAX_NOTE_IMAGE_BYTES) throw new NoteStorageError('invalid-backup')
  const bytes = new Uint8Array(content.length)
  for (let index = 0; index < content.length; index++) {
    bytes[index] = content.charCodeAt(index)
  }
  const detected = detectImageType(bytes)
  if (!detected || type !== detected) throw new NoteStorageError('invalid-backup')
  return { id, name, type: detected, bytes: bytes.buffer }
}

function readBackupSettings(backup: Record<string, unknown>): BackupSettings {
  if (backup.format === LEGACY_BACKUP_FORMAT && backup.version === 1) {
    return { solvedCountries: [] }
  }

  const { solvedCountries, clears, theme } = backup
  if (backup.format !== BACKUP_FORMAT || backup.version !== BACKUP_VERSION ||
      !Array.isArray(solvedCountries) || !solvedCountries.every(isAtlasPlaceCode) ||
      (clears !== undefined && !isClearCount(clears)) ||
      (theme !== undefined && theme !== null && theme !== 'light' && theme !== 'dark')) {
    throw new NoteStorageError('invalid-backup')
  }

  const settings: BackupSettings = { solvedCountries: [...new Set(solvedCountries)] }
  // Backups made before clears were counted leave out the field.
  if (isClearCount(clears)) settings.clears = clears
  if (theme !== undefined) settings.theme = theme
  return settings
}

export function parseBackup(text: string): AppBackup {
  let backup: unknown
  try {
    backup = JSON.parse(text)
  } catch {
    throw new NoteStorageError('invalid-backup')
  }

  if (!isObject(backup) || !Array.isArray(backup.notes)) {
    throw new NoteStorageError('invalid-backup')
  }

  const settings = readBackupSettings(backup)
  const countryCodes = new Set<string>()
  const notes = backup.notes.map((value: unknown) => {
    if (!isObject(value)) throw new NoteStorageError('invalid-backup')
    const { code, markdown, images } = value
    if (!isAtlasPlaceCode(code) || countryCodes.has(code) ||
        typeof markdown !== 'string' || !Array.isArray(images)) {
      throw new NoteStorageError('invalid-backup')
    }

    const note: StoredCountryNote = { code, markdown, images: images.map(decodeImage) }
    const imageIds = new Set(note.images.map(image => image.id))
    if (imageIds.size !== note.images.length || isEmptyNote(note)) {
      throw new NoteStorageError('invalid-backup')
    }

    countryCodes.add(code)
    return note
  })
  return { ...settings, notes }
}

export async function importAppBackup(file: File): Promise<BackupImport> {
  const { notes, ...settings } = parseBackup(await file.text())
  const database = await openNotesDatabase()
  const transaction = database.transaction(NOTES_STORE, 'readwrite')
  const store = transaction.objectStore(NOTES_STORE)
  let imported = 0
  let skipped = 0

  for (const note of notes) {
    const request = store.getKey(note.code)
    request.onsuccess = () => {
      if (request.result === undefined) {
        store.add(note)
        imported++
      } else {
        skipped++
      }
    }
  }

  await transactionFinished(transaction)
  if (imported) noteChanges.dispatchEvent(new Event('change'))
  return { imported, skipped, ...settings }
}
