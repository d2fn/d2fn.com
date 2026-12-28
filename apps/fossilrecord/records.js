export const habitats = {
  F: ['Freshwater', '#0f3ba0'], M: ['Marine', '#2fcf79'],
  T: ['Terrestrial', '#ff6600'], B: ['Brackish', '#f5de00'],
  L: ['Lagoonal', '#00aa50'], V: ['Volant', '#9d3ee5'],
  S: ['Littoral', '#cd0013'], z: ['Unspecified', '#808080'],
}

export function parse(text) {
  return text.trimEnd().split(/\r?\n/).map((line, id) => {
    const [family, kingdom, phylum, group, codes, mask] = line.split('\t')
    const habitat = Object.hasOwn(habitats, codes[0]) ? codes[0] : 'z'
    const names = [kingdom, phylum, group, family].filter(Boolean)
    const search = names.join(' ').toLowerCase()
    const runs = Array.from(mask.matchAll(/1+/g), m => [m.index, m.index + m[0].length])
    const first = runs[0]?.[0] ?? mask.length
    const last = mask.lastIndexOf('1')
    return { id, names, search, family, group, phylum, habitat, mask, runs, first, last, span: last-first }
  })
}

const byName = (a,b) => a.localeCompare(b)
const first = (a,b) => a.first-b.first
const last = (a,b) => (a.last < 0 ? Infinity : a.last) - (b.last < 0 ? Infinity : b.last)
const span = (a,b) => b.span-a.span

export const sorts = {
  original: (a,b) => a.id-b.id,
  first: (a,b) => first(a,b) || last(b,a),
  last: (a,b) => last(a,b) || first(a,b),
  span: (a,b) => span(a,b) || first(a,b) || byName(a.search,b.search),
  phylum: (a,b) => byName(a.phylum,b.phylum) || first(a,b) || last(a,b),
  group: (a,b) => byName(a.group,b.group) || first(a,b) || last(a,b),
  family: (a,b) => byName(a.family,b.family),
  habitat: (a,b) => byName(a.habitat,b.habitat) || span(a,b) || last(b,a),
}
