import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson'

export type City = {
  name: string
  nameEn: string
  nameLocal?: string
  coordinates: [longitude: number, latitude: number]
}

export type Country = {
  code: string
  name: string
  nameEn: string
  region: string
  flag?: string
  flagLabel?: string
  language?: string
  languageEn?: string
  languageTag?: string
  greeting?: string
  capital?: City
  capitalLabel?: string
  capitalLabelEn?: string
  capitalNote?: string
  capitalNoteEn?: string
  cities: City[]
}

export type FlaggedCountry = Country & { flag: string }

export type AtlasGeography = FeatureCollection<
  Polygon | MultiPolygon,
  { code: string | null }
>

export type Atlas = {
  countries: Country[]
  geography: AtlasGeography
  quizFlags: FlaggedCountry[]
}

const countryCode = /^[a-z]{2}$/
const naturalEarthCode = /^ne-[1-9][0-9]{0,9}$/

export function isAtlasPlaceCode(value: unknown): value is string {
  return typeof value === 'string' &&
    (value === 'somaliland' || countryCode.test(value) || naturalEarthCode.test(value))
}

export function atlasUrl(path: string) {
  return `${import.meta.env.BASE_URL}${path}`
}

export function hasFlag(country: Country): country is FlaggedCountry {
  return Boolean(country.flag)
}

function shuffledFlags(countries: Country[]): FlaggedCountry[] {
  const flags = countries.filter(hasFlag)
  for (let index = flags.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1))
    const flag = flags[index]
    flags[index] = flags[other]
    flags[other] = flag
  }
  return flags
}

export function normalizeCountryName(name: string) {
  return name.normalize('NFKD').replace(/[\p{Mark}'’]/gu, '').toLowerCase()
}

// Joining words in the middle of a name do not start a match.
const joiningWords = new Set(['and', 'of', 'the'])

// The name from the start of each word on: "North Korea" gives "north korea" and "korea".
function nameFromEachWord(name: string) {
  return [...name.matchAll(/[^\s'’-]+/gu)]
    .filter(({ 0: word, index }) => index === 0 || !joiningWords.has(word.toLowerCase()))
    .map(({ index }) => normalizeCountryName(name.slice(index)))
}

// Countries whose English name, or a later word in it, starts with the query.
// Names that start with the query come first. Both groups keep their given order.
export function searchCountries<T extends Country>(countries: readonly T[], query: string): T[] {
  const term = normalizeCountryName(query.trim())
  const nameMatches: T[] = []
  const wordMatches: T[] = []
  for (const country of countries) {
    const [name, ...laterWords] = nameFromEachWord(country.nameEn)
    if (name.startsWith(term)) nameMatches.push(country)
    else if (laterWords.some((rest) => rest.startsWith(term))) wordMatches.push(country)
  }
  return [...nameMatches, ...wordMatches]
}

async function readAtlasFile<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(atlasUrl(path), { signal })
  if (!response.ok) throw new Error(`Atlas request failed: ${response.status}`)
  return response.json() as Promise<T>
}

export async function loadAtlas(signal: AbortSignal): Promise<Atlas> {
  const [countries, geography] = await Promise.all([
    readAtlasFile<Country[]>('atlas/countries.json', signal),
    readAtlasFile<AtlasGeography>('atlas/world.json', signal),
  ])
  return { countries, geography, quizFlags: shuffledFlags(countries) }
}
