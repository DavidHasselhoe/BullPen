/**
 * "Funds like QQQ": funds people weigh against each other, by what they set out
 * to own. A fund in none of these has no table.
 * ponytail: a hand-kept list of the common funds; work peers out from overlap
 * itself once more funds are cached than this covers.
 */
const GROUPS: string[][] = [
  ['VOO', 'IVV', 'SPY', 'SPLG', 'VTI', 'ITOT', 'SCHB'],
  ['QQQ', 'QQQM', 'VUG', 'SCHG', 'IWF', 'SPYG', 'MGK'],
  ['XLK', 'VGT', 'FTEC', 'IYW'],
  ['SMH', 'SOXX', 'SOXQ'],
  ['SCHD', 'VYM', 'DGRO', 'VIG', 'HDV', 'DVY', 'SDY'],
  ['JEPI', 'JEPQ', 'QYLD', 'XYLD', 'DIVO'],
  ['IWM', 'VB', 'IJR', 'SCHA', 'VBR', 'IJH', 'VO'],
  ['VXUS', 'VEA', 'IEFA', 'EFA', 'SCHF', 'IXUS'],
  ['VWO', 'IEMG', 'EEM', 'SCHE'],
  ['VT', 'ACWI'],
  ['BND', 'AGG', 'SCHZ', 'SPAB', 'IUSB'],
  ['TLT', 'VGLT', 'SPTL', 'IEF', 'GOVT'],
  ['VNQ', 'SCHH', 'XLRE', 'IYR'],
  ['DIA', 'SPY', 'VOO'],
];

/** Up to five funds like this one, the closest kind first. */
export function peersOf(ticker: string): string[] {
  const group = GROUPS.find((g) => g.includes(ticker));
  return group ? group.filter((t) => t !== ticker).slice(0, 5) : [];
}
