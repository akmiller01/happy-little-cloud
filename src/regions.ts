export type Region = 'coastal' | 'desert' | 'mountains' | 'plains' | 'forest' | 'highlands'

export type TreeStyle = 'cypress' | 'shrub' | 'pine' | 'canopy' | 'tuft'

export interface RidgeSpec {
  baseFrac: number
  amp1: number
  amp2: number
  w1Range: [number, number]
  w2Range: [number, number]
}

export interface RegionHills {
  peaks: boolean
  distant: RidgeSpec
  far: RidgeSpec
  near: RidgeSpec
  treeStyle: TreeStyle
  treeCount: [number, number]
  treeHeight: [number, number]
}

// All 50 states + DC, mapped to an environmental region.
export const STATE_REGION: Record<string, Region> = {
  AL: 'highlands', AK: 'mountains', AZ: 'desert', AR: 'plains', CA: 'coastal',
  CO: 'mountains', CT: 'forest', DE: 'coastal', DC: 'plains', FL: 'coastal',
  GA: 'coastal', HI: 'coastal', ID: 'mountains', IL: 'plains', IN: 'plains',
  IA: 'plains', KS: 'plains', KY: 'highlands', LA: 'plains', ME: 'forest',
  MD: 'coastal', MA: 'forest', MI: 'plains', MN: 'plains', MS: 'plains',
  MO: 'plains', MT: 'mountains', NE: 'plains', NV: 'desert', NH: 'forest',
  NJ: 'forest', NM: 'desert', NY: 'forest', NC: 'highlands', ND: 'plains',
  OH: 'forest', OK: 'plains', OR: 'mountains', PA: 'forest', RI: 'coastal',
  SC: 'highlands', SD: 'plains', TN: 'highlands', TX: 'plains', UT: 'mountains',
  VT: 'forest', VA: 'highlands', WA: 'mountains', WV: 'forest', WI: 'plains',
  WY: 'mountains',
}

const FULL_TO_ABBR: Record<string, string> = {
  Alabama: 'AL', Alaska: 'AK', Arizona: 'AZ', Arkansas: 'AR', California: 'CA',
  Colorado: 'CO', Connecticut: 'CT', Delaware: 'DE', 'District of Columbia': 'DC',
  Florida: 'FL', Georgia: 'GA', Hawaii: 'HI', Idaho: 'ID', Illinois: 'IL',
  Indiana: 'IN', Iowa: 'IA', Kansas: 'KS', Kentucky: 'KY', Louisiana: 'LA',
  Maine: 'ME', Maryland: 'MD', Massachusetts: 'MA', Michigan: 'MI', Minnesota: 'MN',
  Mississippi: 'MS', Missouri: 'MO', Montana: 'MT', Nebraska: 'NE', Nevada: 'NV',
  'New Hampshire': 'NH', 'New Jersey': 'NJ', 'New Mexico': 'NM', 'New York': 'NY',
  'North Carolina': 'NC', 'North Dakota': 'ND', Ohio: 'OH', Oklahoma: 'OK',
  Oregon: 'OR', Pennsylvania: 'PA', 'Rhode Island': 'RI', 'South Carolina': 'SC',
  'South Dakota': 'SD', Tennessee: 'TN', Texas: 'TX', Utah: 'UT', Vermont: 'VT',
  Virginia: 'VA', Washington: 'WA', 'West Virginia': 'WV', Wisconsin: 'WI',
  Wyoming: 'WY',
}

export function regionForState(state: string): Region {
  const s = (state ?? '').trim()
  if (!s) return 'highlands'
  const abbr = FULL_TO_ABBR[s] ?? (s.length <= 2 ? s.toUpperCase() : null)
  if (!abbr) return 'highlands'
  return STATE_REGION[abbr] ?? 'highlands'
}

// Per-region color the distant layer is tinted toward when atmospheric haze mixes in.
export const DISTANT_TINT: Record<Region, string> = {
  coastal: '#e6d9b8',
  desert: '#e0c193',
  mountains: '#b9c6e2',
  plains: '#b8cda0',
  forest: '#93ba8c',
  highlands: '#a8b7d4',
}

export const REGION_HILLS: Record<Region, RegionHills> = {
  coastal: {
    distant: { baseFrac: 0.68, amp1: 12, amp2: 8,  w1Range: [0.004, 0.006],  w2Range: [0.010, 0.016] },
    peaks: false,
    far: { baseFrac: 0.70, amp1: 12, amp2: 8, w1Range: [0.004, 0.0065], w2Range: [0.011, 0.017] },
    near: { baseFrac: 0.79, amp1: 19, amp2: 11, w1Range: [0.004, 0.0065], w2Range: [0.011, 0.017] },
    treeStyle: 'cypress', treeCount: [8, 13], treeHeight: [30, 56],
  },
  desert: {
    distant: { baseFrac: 0.70, amp1: 6,  amp2: 4,  w1Range: [0.003, 0.005],  w2Range: [0.008, 0.012] },
    peaks: false,
    far: { baseFrac: 0.71, amp1: 5, amp2: 4, w1Range: [0.003, 0.005], w2Range: [0.008, 0.012] },
    near: { baseFrac: 0.80, amp1: 8, amp2: 5, w1Range: [0.003, 0.005], w2Range: [0.008, 0.012] },
    treeStyle: 'shrub', treeCount: [5, 9], treeHeight: [8, 14],
  },
  mountains: {
    distant: { baseFrac: 0.58, amp1: 120, amp2: 70,  w1Range: [0.009, 0.014],  w2Range: [0.020, 0.036] },
    peaks: true,
    far: { baseFrac: 0.64, amp1: 84, amp2: 50, w1Range: [0.010, 0.015], w2Range: [0.024, 0.040] },
    near: { baseFrac: 0.77, amp1: 96, amp2: 58, w1Range: [0.010, 0.015], w2Range: [0.024, 0.040] },
    treeStyle: 'pine', treeCount: [4, 8], treeHeight: [24, 44],
  },
  plains: {
    distant: { baseFrac: 0.70, amp1: 20, amp2: 12, w1Range: [0.004, 0.006],  w2Range: [0.010, 0.016] },
    peaks: false,
    far: { baseFrac: 0.71, amp1: 13, amp2: 7, w1Range: [0.004, 0.0062], w2Range: [0.010, 0.016] },
    near: { baseFrac: 0.80, amp1: 18, amp2: 10, w1Range: [0.004, 0.0062], w2Range: [0.010, 0.016] },
    treeStyle: 'tuft', treeCount: [6, 11], treeHeight: [8, 14],
  },
  forest: {
    distant: { baseFrac: 0.64, amp1: 42, amp2: 26, w1Range: [0.005, 0.008],  w2Range: [0.010, 0.017] },
    peaks: false,
    far: { baseFrac: 0.70, amp1: 23, amp2: 14, w1Range: [0.005, 0.008], w2Range: [0.010, 0.017] },
    near: { baseFrac: 0.79, amp1: 31, amp2: 18, w1Range: [0.005, 0.008], w2Range: [0.010, 0.017] },
    treeStyle: 'canopy', treeCount: [12, 19], treeHeight: [24, 44],
  },
  highlands: {
    distant: { baseFrac: 0.65, amp1: 44, amp2: 28, w1Range: [0.005, 0.008],  w2Range: [0.010, 0.017] },
    peaks: false,
    far: { baseFrac: 0.70, amp1: 21, amp2: 13, w1Range: [0.005, 0.008], w2Range: [0.011, 0.017] },
    near: { baseFrac: 0.79, amp1: 29, amp2: 17, w1Range: [0.005, 0.008], w2Range: [0.011, 0.017] },
    treeStyle: 'pine', treeCount: [8, 14], treeHeight: [26, 48],
  },
}
