/** A fund's SEC series name, readable: "Invesco QQQ Trust, Series 1" -> "Invesco QQQ Trust", "VANGUARD 500 INDEX FUND" -> "Vanguard 500 Index Fund". */
export function secFundName(raw: string): string {
  const name = raw.replace(/,?\s+Series\s+\d+$/i, '').replace(/\(R\)/g, '').replace(/\s{2,}/g, ' ').trim();
  return name === name.toUpperCase() ? name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : name;
}
