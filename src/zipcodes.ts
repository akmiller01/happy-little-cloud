export const RAND_ZIPS: readonly string[] = [
  '10001', // New York-ish
  '60601', // Chicago-ish
  '33101', // Miami-ish
  '94110', // San Francisco-ish
  '98109', // Seattle-ish
  '85001', // Phoenix-ish
  '80202', // Denver-ish
  '89101', // Las Vegas-ish
  '77002', // Houston-ish
  '75201', // Dallas-ish
  '55401', // Minneapolis-ish
  '37203', // Nashville-ish
  '97210', // Portland-ish
  '19101', // Philadelphia-ish
  '78701', // Austin-ish
  '58102', // Fargo-ish
  '28804', // Grand Junction-ish
  '85201', // Tucson-ish
  '20737', // Riverdale, MD
]

export const FALLBACK_ZIP = '10001'

export function pickRandomZip(seed: number): string {
  return RAND_ZIPS[Math.floor((seed % 100000) / 100000 * RAND_ZIPS.length)]
}
