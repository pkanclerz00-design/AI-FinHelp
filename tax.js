// Stawki na 2026 r. Szacunek liczony osobno dla każdego źródła przychodu.
const scale = x => x <= 120000 ? x * 0.12 : 14400 + (x - 120000) * 0.32
const r = n => Math.round(n * 100) / 100

export function calc(item, date, G) {
  const type = item.type || 'netto'
  const zero = { brutto: G, emerytalna: 0, rentowa: 0, chorobowa: 0, wypadkowa: 0, fp: 0, zdrowotna: 0, pit: 0, netto: G }
  if (type === 'netto') return zero
  const b2b = type === 'skala' || type === 'liniowy'
  const months = +date.slice(5, 7) - (item.from.slice(0, 4) === date.slice(0, 4) ? +item.from.slice(5, 7) : 1) + 1
  let zusSum = 0, baseSum = 0, young = 0, healthSum = 0, out = zero
  for (let m = 0; m < months; m++) {
    const o = { ...zero }
    if (b2b) Object.assign(o, { emerytalna: 1103.27, rentowa: 452.16, wypadkowa: 94.39, fp: 138.47, chorobowa: item.sick ? 138.47 : 0 })
    else if (type !== 'dzielo') {
      const z = Math.min(G, Math.max(0, 282600 - zusSum)); zusSum += G
      Object.assign(o, { emerytalna: r(z * 0.0976), rentowa: r(z * 0.015), chorobowa: type === 'uop' || item.sick ? r(G * 0.0245) : 0 })
    }
    const social = o.emerytalna + o.rentowa + o.chorobowa + o.wypadkowa + o.fp
    if (b2b) o.zdrowotna = r(Math.max(432.54, (G - social) * (type === 'skala' ? 0.09 : 0.049)))
    else if (type !== 'dzielo') o.zdrowotna = r((G - social) * 0.09)
    const cost = type === 'uop' ? 250 : type === 'zlecenie' || type === 'dzielo' ? (G - social) * 0.2 : 0
    let base = Math.max(0, G - social - cost)
    if (item.young && (type === 'uop' || type === 'zlecenie')) {
      const free = Math.min(G, Math.max(0, 85528 - young)); young += free; base *= 1 - free / G
    }
    if (type === 'liniowy') {
      const d = Math.min(o.zdrowotna, 14100 - healthSum); healthSum += d
      o.pit = Math.round(Math.max(0, base - d) * 0.19)
    } else o.pit = Math.round(Math.max(0, scale(baseSum + base) - scale(baseSum) - (item.pit2 ? 300 : 0)))
    baseSum += base
    o.netto = r(G - social - o.zdrowotna - o.pit)
    out = o
  }
  return out
}
