import { isAtlasPlaceCode } from './atlas'
import type { BackupSettings, ThemePreference } from './country-notes'

export type StudySettings = {
  solved: ReadonlySet<string>
  clears: number
  theme: ThemePreference
}

const masteredKey = 'worldmap.mastered'
const clearsKey = 'worldmap.clears'
const themeKey = 'worldmap.theme'

function readSolved(): Set<string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(masteredKey) ?? '[]')
    if (Array.isArray(saved)) return new Set(saved.filter(isAtlasPlaceCode))
  } catch {
    // The quiz also works if the browser blocks storage.
  }
  return new Set()
}

function readClears() {
  try {
    const saved = Number(localStorage.getItem(clearsKey))
    if (Number.isSafeInteger(saved) && saved > 0) return saved
  } catch {
    // Clears are still counted for the current session.
  }
  return 0
}

function readTheme(): ThemePreference {
  try {
    const saved = localStorage.getItem(themeKey)
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // The theme can still be changed for the current session.
  }
  return null
}

export function readBrowserSettings(): StudySettings {
  return { solved: readSolved(), clears: readClears(), theme: readTheme() }
}

export function saveBrowserSettings(settings: StudySettings) {
  try {
    localStorage.setItem(masteredKey, JSON.stringify([...settings.solved]))
    localStorage.setItem(clearsKey, String(settings.clears))
  } catch {
    // Storage restrictions do not affect the current session.
  }
  try {
    if (settings.theme) localStorage.setItem(themeKey, settings.theme)
    else localStorage.removeItem(themeKey)
  } catch {
    // Keep the selected theme available for the current session.
  }
}

export function addSolved(settings: StudySettings, codes: Iterable<string>, quizCodes: readonly string[]): StudySettings {
  const solved = new Set([...settings.solved, ...codes])
  if (quizCodes.length > 0 && quizCodes.every((code) => solved.has(code))) {
    return { ...settings, solved: new Set(), clears: settings.clears + 1 }
  }
  return solved.size === settings.solved.size ? settings : { ...settings, solved }
}

export function settingsFromBackup({ solvedCountries, clears, theme }: BackupSettings): StudySettings {
  return { solved: new Set(solvedCountries), clears: clears ?? 0, theme: theme ?? null }
}

export function settingsForBackup({ solved, clears, theme }: StudySettings): Required<BackupSettings> {
  return { solvedCountries: [...solved], clears, theme }
}

export function mergeBackupSettings(settings: StudySettings, backup: BackupSettings, quizCodes: readonly string[]): StudySettings {
  const clears = Math.max(settings.clears, backup.clears ?? 0)
  const theme = backup.theme === undefined ? settings.theme : backup.theme
  const combined = clears === settings.clears && theme === settings.theme ? settings : { ...settings, clears, theme }
  return addSolved(combined, backup.solvedCountries, quizCodes)
}
