import type { Book, Recipe } from './model.ts'

const fractions = new Map([
  ['⅛', 1/8], ['⅙', 1/6], ['¼', 1/4], ['⅓', 1/3], ['⅜', 3/8],
  ['½', 1/2], ['⅝', 5/8], ['⅔', 2/3], ['¾', 3/4], ['⅚', 5/6], ['⅞', 7/8],
])

const units: Record<string, string> = {
  cup: 'cup', cups: 'cup', tablespoon: 'tbsp', tablespoons: 'tbsp', tbsp: 'tbsp',
  teaspoon: 'tsp', teaspoons: 'tsp', tsp: 'tsp', lb: 'lb', lbs: 'lb', pound: 'lb',
  pounds: 'lb', oz: 'oz', ounce: 'oz', ounces: 'oz', clove: 'clove', cloves: 'clove',
  g: 'g', kg: 'kg', ml: 'ml', l: 'L',
}
const volume: Record<string, number> = { cup: 48, tbsp: 3, tsp: 1 }

function readAmount(raw: string) {
  let value = 0
  for (const part of raw.trim().split(/\s+/)) {
    const fraction = fractions.get(part.slice(-1))
    if (fraction) {
      value += Number(part.slice(0, -1)) + fraction
    } else if (part.includes('/')) {
      const [top, bottom] = part.split('/').map(Number)
      value += top / bottom
    } else value += Number(part)
  }
  return value > 0 && Number.isFinite(value) ? value : null
}

// Keep free-form lines intact if a leading measurement can't be parsed safely.
export function ingredient(line: string) {
  const [main, ...extra] = line.trim().split(',')
  const note = extra.join(',').trim()
  const match = main.match(/^((?:\d+\s+)?\d+\/\d+|\d*[⅛⅙¼⅓⅜½⅝⅔¾⅚⅞]|\d*\.?\d+)\s+(.+)$/)
  const amount = match ? readAmount(match[1]) : null
  if (!match || amount === null || /^[-–—]|^to\s/i.test(match[2]) || !match[2].trim()) {
    return { name: main.trim(), note, amount: null, unit: '' }
  }
  const words = match[2].trim().split(/\s+/)
  const first = words[0].toLowerCase().replace(/\.$/, '')
  if (words.length > 1 && Object.hasOwn(units, first)) {
    return { name: words.slice(1).join(' '), note, amount, unit: units[first] }
  }
  return { name: match[2], note, amount, unit: '' }
}

export function fraction(value: number): string {
  const whole = Math.floor(value)
  if (Math.abs(value - Math.round(value)) < 0.00001) return String(Math.round(value))
  for (const [symbol, number] of fractions) {
    if (Math.abs(value - whole - number) < 0.00001) return (whole || '') + symbol
  }
  if (value > 0 && value < 0.01) return '<0.01'
  return String(Math.round(value * 100) / 100)
}

function measure(amount: number, unit: string) {
  const plural = (unit === 'cup' || unit === 'clove') && amount > 1
  return (fraction(amount) + ' ' + unit + (plural ? 's' : '')).trim()
}

function volumeMeasure(tsp: number) {
  if (tsp >= 12 && (tsp % 12 === 0 || tsp % 16 === 0)) return measure(tsp / 48, 'cup')
  if (tsp >= 3 && (tsp % 1.5 === 0 || tsp >= 12)) return measure(tsp / 3, 'tbsp')
  return measure(tsp, 'tsp')
}

export function scaleLine(line: string, multiplier: number) {
  const { name, note, amount, unit } = ingredient(line)
  if (!amount) return { quantity: '', name, note }
  const count = amount * multiplier
  const quantity = multiplier !== 1 && volume[unit]
    ? volumeMeasure(count * volume[unit])
    : measure(count, unit)
  let label = name
  if (count <= 1 && name === 'chicken breasts' && !unit) label = 'chicken breast'
  if (count > 1 && !unit && /^lemon$/i.test(name)) label += 's'
  return { quantity, name: label, note }
}

function aisle(name: string) {
  if (/\b(chicken breasts?|beef|pork|turkey|salmon|shrimp|fish)\b/i.test(name)) return 'Meat & fish'
  if (/\b(milk|parmesan|cheese|cream|butter|yogurt|eggs?)\b/i.test(name)) return 'Dairy & eggs'
  if (/\b(lemon|tomatoes|garlic|spinach|parsley|onion|lime|carrots?|potatoes|peppers|lettuce|basil)\b/i.test(name)) return 'Produce'
  if (/\b(oil|salt|pepper|seasoning|oregano|sugar|rice|pasta|flour|vinegar)\b/i.test(name)) return 'Pantry'
  return 'Other'
}

interface Part {
  recipe: Recipe
  quantity: string
  note: string
  amount: number | null
  unit: string
  upper?: number
}

function combined(parts: Part[], name: string) {
  const totals = new Map<string, { low: number, high: number }>()
  const extras = new Set<string>()
  for (const part of parts) {
    if (part.amount === null) {
      if (name === 'lemon' && part.note.includes('wedges')) extras.add('wedges')
      continue
    }
    let { amount, unit } = part
    if (volume[unit]) {
      amount *= volume[unit]
      unit = 'tsp'
    } else if (unit === 'lb') {
      amount *= 16
      unit = 'oz'
    }
    const total = totals.get(unit) || { low: 0, high: 0 }
    total.low += amount
    total.high += part.upper ?? amount
    totals.set(unit, total)
  }
  const labels: string[] = []
  for (const [unit, total] of totals) {
    if (unit === 'tsp') labels.push(volumeMeasure(total.low))
    else if (unit === 'oz') {
      const divisor = total.low >= 16 ? 16 : 1
      const prefix = total.low !== total.high ? fraction(total.low / divisor) + '–' : ''
      labels.push(prefix + measure(total.high / divisor, divisor === 16 ? 'lb' : 'oz'))
    } else labels.push(measure(total.low, unit))
  }
  if (!labels.length && !extras.size) return parts[0].note || 'As needed'
  return [...labels, ...extras].join(' + ')
}

export const aisles = ['Produce', 'Meat & fish', 'Dairy & eggs', 'Pantry', 'Other']

export function groceries(book: Pick<Book, 'recipes' | 'shopping'>) {
  const groups = new Map<string, Part[]>()
  for (const recipe of book.recipes) {
    const count = book.shopping[recipe.id]
    if (!count) continue
    const scale = count / recipe.servings
    for (const line of recipe.ingredients) {
      const item = ingredient(line)
      const key = item.name.toLowerCase().replace(/^lemons$/, 'lemon')
      const parts = groups.get(key) ?? []
      const part: Part = {
        recipe, quantity: scaleLine(line, scale).quantity, note: item.note,
        amount: item.amount === null ? null : item.amount * scale, unit: item.unit,
      }
      if (key === 'chicken breasts' && part.amount && !item.unit && item.note.includes('6–8 oz each')) {
        part.unit = 'oz'
        part.upper = part.amount * 8
        part.amount *= 6
      }
      parts.push(part)
      groups.set(key, parts)
    }
  }
  return Array.from(groups.entries(), ([name, parts]) => {
    const quantity = combined(parts, name)
    const label = name.charAt(0).toUpperCase() + name.slice(1)
    const recipeIds = new Set(parts.map(p => p.recipe.id))
    return {
      id: name + '|' + quantity, label, quantity, aisle: aisle(name), parts,
      shared: recipeIds.size > 1, optional: parts.every(p => /optional/i.test(p.note)),
    }
  })
}

export function updateList(book: Book, shopping: Book['shopping']) {
  const items = new Set(groceries({ ...book, shopping }).map(row => row.id))
  return { ...book, shopping, checked: book.checked.filter(id => items.has(id)) }
}
