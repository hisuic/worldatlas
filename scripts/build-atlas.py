#!/usr/bin/env python3
"""Build the committed, static atlas assets. This is optional for app builds."""

import argparse
from collections import defaultdict
import json
from pathlib import Path
import shutil
import tarfile
from tempfile import TemporaryDirectory
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "public" / "atlas"
SOURCE = Path(__file__).resolve().parent
NATURAL_EARTH_REVISION = "f1890d9f152c896d250a77557a5751a93d494776"
NATURAL_EARTH_URL = (
    "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/"
    f"{NATURAL_EARTH_REVISION}/geojson"
)
FLAG_ARCHIVE_URL = "https://registry.npmjs.org/flag-icons/-/flag-icons-7.6.0.tgz"

REGIONS = {
    "Africa": "アフリカ",
    "Antarctica": "南極",
    "Asia": "アジア",
    "Europe": "ヨーロッパ",
    "North America": "北アメリカ",
    "Oceania": "オセアニア",
    "South America": "南アメリカ",
}
REGION_OVERRIDES = {"mv": "アジア", "mu": "アフリカ", "sc": "アフリカ"}
COUNTRY_NAMES = {
    "cn": "中国",
    "kp": "北朝鮮",
    "kr": "韓国",
    "ml": "マリ",
    "mn": "モンゴル",
    "ne-1159320531": "北キプロス",
    "th": "タイ",
    "tw": "台湾",
}
COUNTRY_NAMES_EN = {
    "ci": "Côte d’Ivoire",
    "cn": "China",
    "cv": "Cabo Verde",
    "cz": "Czechia",
    "mo": "Macao",
    "ne-1159320531": "Northern Cyprus",
    "tl": "Timor-Leste",
    "tr": "Türkiye",
    "us": "United States",
}
LOCAL_NAME_COLUMNS = {
    "ar": "NAME_AR",
    "bn": "NAME_BN",
    "de": "NAME_DE",
    "el": "NAME_EL",
    "es": "NAME_ES",
    "fa": "NAME_FA",
    "fa-AF": "NAME_FA",
    "fr": "NAME_FR",
    "he": "NAME_HE",
    "hi": "NAME_HI",
    "hu": "NAME_HU",
    "id": "NAME_ID",
    "it": "NAME_IT",
    "ja": "NAME_JA",
    "ko": "NAME_KO",
    "nl": "NAME_NL",
    "pl": "NAME_PL",
    "pt": "NAME_PT",
    "ru": "NAME_RU",
    "sv": "NAME_SV",
    "tr": "NAME_TR",
    "uk": "NAME_UK",
    "ur": "NAME_UR",
    "vi": "NAME_VI",
    "zh-Hans": "NAME_ZH",
    "zh-Hant": "NAME_ZHT",
}
ADDITIONAL_CATALOG_CODES = {"aq", "gl", "hk", "mo", "somaliland"}
CAPITAL_FREE_CODES = {"aq", "hk", "mo", "somaliland"}
FLAGLESS_CODES = {"aq"}
FEATURE_CODE_OVERRIDES = {"SOL": "somaliland"}
# Natural Earth's ISO fields sometimes assign one sovereign code to several
# regions. Use the administrative code to select each regional flag.
REGION_FLAG_ASSETS = {
    "ABW": "aw",
    "AIA": "ai",
    "ALD": "ax",
    "ASM": "as",
    "ATC": "au",
    "ATF": "tf",
    "BLM": "fr",
    "BMU": "bm",
    "COK": "ck",
    "CUW": "cw",
    "CYM": "ky",
    "FLK": "fk",
    "FRO": "fo",
    "GGY": "gg",
    "GUM": "gu",
    "HMD": "au",
    "IMN": "im",
    "JEY": "je",
    "KOS": "xk",
    "MAF": "fr",
    "MNP": "mp",
    "MSR": "ms",
    "NCL": "nc",
    "NFK": "nf",
    "NIU": "nu",
    "PCN": "pn",
    "PRI": "pr",
    "PYF": "pf",
    "SAH": "eh",
    "SGS": "gs",
    "SHN": "sh-hl",
    "SPM": "fr",
    "SXM": "sx",
    "TCA": "tc",
    "VGB": "vg",
    "VIR": "vi",
    "WLF": "fr",
}
SUPPLEMENTAL_FLAGS_BY_ADMIN = {
    "CYN": "northern-cyprus",
    "IOT": "british-indian-ocean-territory",
    "SOL": "somaliland",
}
REGION_FLAG_LABELS = {
    "ATC": "Flag of Australia",
    "BLM": "Flag of France",
    "HMD": "Flag of Australia",
    "MAF": "Flag of France",
    "NCL": "Kanak flag",
    "SAH": "Sahrawi flag",
    "SPM": "Flag of France",
    "WLF": "Flag of France",
}
# Keep additional coastline detail where a small territory or coastal capital
# would otherwise be hard to place on its country map.
DETAILED_GEOMETRY = {
    "bb", "bh", "bs", "cv", "cy", "dj", "fj", "fm", "gm", "gn", "il", "ki",
    "km", "lb", "lr", "mc", "mh", "mo", "mv", "nr", "pt", "pw", "sc", "tv", "va", "vc",
}
SQUARE_FLAGS = {"ch", "va"}


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def download(cache, filename, url):
    destination = cache / filename
    if not destination.exists():
        print(f"Downloading {filename}")
        partial = destination.with_suffix(".part")
        with urlopen(url, timeout=90) as source, partial.open("wb") as output:
            shutil.copyfileobj(source, output)
        partial.replace(destination)
    return destination


def natural_earth(cache, name):
    path = download(cache, f"worldmap-{name}.json", f"{NATURAL_EARTH_URL}/{name}.geojson")
    return read_json(path)["features"]


def languages_by_country():
    languages = {}
    for tag, (language, greeting, codes, language_en) in read_json(SOURCE / "greetings.json").items():
        for code in codes.split():
            if code in languages:
                raise ValueError(f"Duplicate country code: {code}")
            languages[code] = {
                "language": language,
                "languageEn": language_en,
                "languageTag": tag,
                "greeting": greeting,
            }
    return languages


def country_features(features, country_codes):
    by_code = {}
    for feature in features:
        properties = feature["properties"]
        code = FEATURE_CODE_OVERRIDES.get(properties["ADM0_A3"], properties["ISO_A2_EH"].lower())
        if code not in country_codes:
            continue
        # Prefer the country itself where Natural Earth also assigns the
        # ISO code to a territory, enclave, or other map unit.
        if code not in by_code or properties["ADM0_A3"] == properties["ISO_A3_EH"]:
            by_code[code] = feature
    return by_code


def additional_regions(features, named_features):
    named_ids = {id(feature) for feature in named_features.values()}
    regions = {}
    for feature in features:
        if id(feature) in named_ids:
            continue

        ne_id = feature["properties"]["NE_ID"]
        if type(ne_id) is not int or not 1 <= ne_id <= 9_999_999_999:
            raise ValueError(f"Invalid Natural Earth feature ID: {ne_id!r}")
        code = f"ne-{ne_id}"
        if code in regions:
            raise ValueError(f"Duplicate map region code: {code}")
        regions[code] = feature
    return regions


def source_name(properties, fields, fallback):
    for key in fields:
        name = properties.get(key)
        if isinstance(name, str) and name.strip() not in {"", "-99"}:
            return name.strip()
    return fallback


def region_entry(code, feature):
    properties = feature["properties"]
    english = source_name(properties, ("NAME_EN", "ADMIN", "NAME"), "Unnamed region")
    japanese = source_name(properties, ("NAME_JA",), english)
    entry = {
        "code": code,
        "name": COUNTRY_NAMES.get(code, japanese),
        "nameEn": COUNTRY_NAMES_EN.get(code, english),
        "region": REGIONS.get(properties.get("CONTINENT"), "その他の地域"),
        "cities": [],
    }
    admin = properties["ADM0_A3"]
    flag_asset = SUPPLEMENTAL_FLAGS_BY_ADMIN.get(admin) or REGION_FLAG_ASSETS.get(admin)
    if flag_asset:
        entry["flag"] = f"atlas/flags/{flag_asset}.svg"
        if admin in REGION_FLAG_LABELS:
            entry["flagLabel"] = REGION_FLAG_LABELS[admin]
    return entry


def coordinate(value):
    return round(value, 5) or 0


def ring_for_d3(ring, exterior):
    ring = [[coordinate(x), coordinate(y)] for x, y in ring]
    # D3 uses clockwise exterior rings for polygons smaller than a hemisphere.
    signed_area = sum(
        x1 * y2 - x2 * y1
        for (x1, y1), (x2, y2) in zip(ring, ring[1:])
    )
    clockwise = signed_area < 0
    if clockwise != exterior:
        ring.reverse()
    return ring


def compact_geometry(source):
    def polygon(rings):
        return [ring_for_d3(ring, index == 0) for index, ring in enumerate(rings)]

    kind = source["type"]
    if kind == "Polygon":
        coordinates = polygon(source["coordinates"])
    else:
        coordinates = [polygon(rings) for rings in source["coordinates"]]
    return {"type": kind, "coordinates": coordinates}


def make_world(low_detail, countries_low, countries_high):
    code_by_feature = {id(feature): code for code, feature in countries_low.items()}
    features = []
    for original in low_detail:
        code = code_by_feature[id(original)]
        feature = countries_high[code] if code in DETAILED_GEOMETRY else original
        features.append({
            "type": "Feature",
            "properties": {"code": code},
            "geometry": compact_geometry(feature["geometry"]),
            "id": code,
        })
    for code in sorted(countries_high.keys() - countries_low.keys()):
        features.append({
            "type": "Feature",
            "id": code,
            "properties": {"code": code},
            "geometry": compact_geometry(countries_high[code]["geometry"]),
        })
    return features


def places_by_country(features, countries):
    country_codes = {
        feature["properties"]["ADM0_A3"]: code for code, feature in countries.items()
    }
    by_country = defaultdict(list)
    for feature in features:
        properties = feature["properties"]
        code = country_codes.get(properties["ADM0_A3"])
        if code is None and properties["ISO_A2"].lower() in countries:
            code = properties["ISO_A2"].lower()
        if code:
            by_country[code].append(feature)
    return by_country


def label_place(feature, japanese_names, place_names, local_names, language):
    properties = feature["properties"]
    source_name = properties["NAME"]
    name = japanese_names.get(source_name) or properties["NAME_JA"] or source_name
    name_en = properties["NAME_EN"] or source_name
    lon, lat = feature["geometry"]["coordinates"]
    name_local = local_names.get(properties["WIKIDATAID"])
    if not name_local and language in LOCAL_NAME_COLUMNS:
        name_local = properties[LOCAL_NAME_COLUMNS[language]]
    if source_name in place_names:
        name_en, name_local = place_names[source_name]
    return place_from_row((name, lon, lat, name_en, name_local))


def place_from_row(row):
    name, lon, lat, name_en, *local_names = row
    result = {"name": name, "nameEn": name_en}
    name_local = local_names[0] if local_names else None
    if name_local and name_local.casefold() != name_en.casefold():
        result["nameLocal"] = name_local
    result["coordinates"] = [coordinate(lon), coordinate(lat)]
    return result


def build_places(code, places, overrides, local_names, language):
    by_name = {place["properties"]["NAME"]: place for place in places}
    japanese_names = overrides["placeNames"].get(code, {})
    place_names = overrides["localizedPlaceNames"].get(code, {})

    def label(place):
        return label_place(place, japanese_names, place_names, local_names, language)

    explicit = overrides["capitals"].get(code)
    name_override = overrides["capitalBySourceName"].get(code)
    if code in CAPITAL_FREE_CODES:
        capital = None
    elif explicit:
        capital = place_from_row(explicit)
    elif name_override:
        capital = label(by_name.pop(name_override))
    else:
        candidates = [
            name for name, place in by_name.items()
            if place["properties"]["FEATURECLA"] == "Admin-0 capital"
        ]
        if len(candidates) != 1:
            raise ValueError(f"Select a capital for {code}: {candidates}")
        capital = label(by_name.pop(candidates[0]))

    if code in overrides["citiesBySourceName"]:
        cities = [label(by_name[name]) for name in overrides["citiesBySourceName"][code]]
    elif capital is None:
        cities = []
    else:
        places_by_population = sorted(
            by_name.values(), key=lambda place: -place["properties"]["POP_MAX"]
        )
        cities = []
        city_names = {capital["name"]}
        for place in places_by_population:
            city = label(place)
            dx = abs(city["coordinates"][0] - capital["coordinates"][0])
            dy = abs(city["coordinates"][1] - capital["coordinates"][1])
            if explicit and dx < 0.03 and dy < 0.03:
                continue
            if city["name"] not in city_names:
                cities.append(city)
                city_names.add(city["name"])
            if len(cities) == 3:
                break

    cities.extend(
        place_from_row(place) for place in overrides["supplementalCities"].get(code, [])
    )
    return capital, cities[:3]


def write_json(path, body):
    path.write_text(body + "\n", encoding="utf-8")


def json_line(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def collection_rows(values):
    return "[\n" + ",\n".join(map(json_line, values)) + "\n]"


def generate(cache, stage):
    world_50m = natural_earth(cache, "ne_50m_admin_0_countries")
    world_10m = natural_earth(cache, "ne_10m_admin_0_countries")
    languages = languages_by_country()
    catalog_codes = languages.keys() | ADDITIONAL_CATALOG_CODES
    if len(languages.keys() - ADDITIONAL_CATALOG_CODES) != 196:
        raise ValueError("The base atlas catalog must contain 196 countries.")
    countries_low = country_features(world_50m, catalog_codes)
    countries_high = country_features(world_10m, catalog_codes)
    regions = additional_regions(world_50m, countries_low)
    place_features = natural_earth(cache, "ne_10m_populated_places")
    places = places_by_country(place_features, countries_high)
    overrides = read_json(SOURCE / "place-overrides.json")
    local_names = read_json(SOURCE / "wikidata-place-names.json")
    world = make_world(world_50m, countries_low | regions, countries_high)
    world_codes = {feature["id"] for feature in world}
    if world_codes != catalog_codes | regions.keys() or len(world_codes) != len(world):
        raise ValueError("The world map must have one feature for each atlas entry.")

    countries = []
    for code in sorted(catalog_codes):
        phrases = languages.get(code, {})
        p = countries_high[code]["properties"]
        name = COUNTRY_NAMES.get(code, p["NAME_JA"])
        region = REGION_OVERRIDES.get(code) or REGIONS[p["CONTINENT"]]
        capital, cities = build_places(code, places[code], overrides, local_names, phrases.get("languageTag"))
        country = {
            "code": code,
            "name": name,
            "nameEn": COUNTRY_NAMES_EN.get(code, p["NAME_EN"]),
            "region": region,
        }
        if code not in FLAGLESS_CODES:
            flag_asset = SUPPLEMENTAL_FLAGS_BY_ADMIN.get(p["ADM0_A3"], code)
            country["flag"] = f"atlas/flags/{flag_asset}.svg"
        country.update(phrases)
        if capital is not None:
            country["capital"] = capital
        country["cities"] = cities
        for field, group in (
            ("capitalLabel", "capitalLabels"),
            ("capitalLabelEn", "capitalLabelsEn"),
            ("capitalNote", "capitalNotes"),
            ("capitalNoteEn", "capitalNotesEn"),
        ):
            if code in overrides[group]:
                country[field] = overrides[group][code]
        countries.append(country)

    countries.extend(region_entry(code, feature) for code, feature in regions.items())
    countries.sort(key=lambda entry: entry["code"])

    flagged_entries = [entry for entry in countries if "flag" in entry]
    flag_assets = {Path(entry["flag"]).stem for entry in flagged_entries}
    supplemental_assets = set(SUPPLEMENTAL_FLAGS_BY_ADMIN.values())
    flags = stage / "flags"
    flags.mkdir()
    archive = download(cache, "worldmap-flag-icons.tgz", FLAG_ARCHIVE_URL)
    with tarfile.open(archive, "r:gz") as tar:
        (flags / "LICENSE.txt").write_bytes(tar.extractfile("package/LICENSE").read())
        for asset in sorted(flag_assets):
            filename = f"{asset}.svg"
            if asset in supplemental_assets:
                shutil.copyfile(SOURCE / "flag-assets" / filename, flags / filename)
                continue
            aspect = "1x1" if asset in SQUARE_FLAGS else "4x3"
            svg = tar.extractfile(f"package/flags/{aspect}/{filename}").read()
            (flags / filename).write_bytes(svg)

    write_json(stage / "countries.json", collection_rows(countries))
    write_json(stage / "world.json", '{"type":"FeatureCollection","features":' + collection_rows(world) + "}")
    print(
        f"Generated {len(countries)} atlas entries, {len(world)} map features, "
        f"and {len(flagged_entries)} flags ({len(flag_assets)} SVGs)."
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, help="reuse the upstream files in this directory")
    args = parser.parse_args()

    with TemporaryDirectory(prefix="worldmap-atlas-") as scratch:
        cache = args.cache or Path(scratch) / "cache"
        cache.mkdir(parents=True, exist_ok=True)
        stage = Path(scratch) / "atlas"
        stage.mkdir()
        generate(cache, stage)
        shutil.copytree(stage, OUTPUT, dirs_exist_ok=True)


if __name__ == "__main__":
    main()
