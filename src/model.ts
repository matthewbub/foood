export const nutrients = [
  ['calories', 'Calories', 'kcal'],
  ['protein', 'Protein', 'g'],
  ['carbs', 'Carbohydrates', 'g'],
  ['fat', 'Total fat', 'g'],
  ['saturatedFat', 'Saturated fat', 'g'],
  ['monounsaturatedFat', 'Monounsaturated fat', 'g'],
  ['polyunsaturatedFat', 'Polyunsaturated fat', 'g'],
  ['transFat', 'Trans fat', 'g'],
  ['fiber', 'Fiber', 'g'],
  ['sugar', 'Sugar', 'g'],
  ['sodium', 'Sodium', 'mg'],
  ['cholesterol', 'Cholesterol', 'mg'],
  ['potassium', 'Potassium', 'mg'],
  ['calcium', 'Calcium', 'mg'],
  ['iron', 'Iron', 'mg'],
  ['vitaminA', 'Vitamin A', 'IU'],
  ['vitaminC', 'Vitamin C', 'mg'],
  ['vitaminD', 'Vitamin D', 'mcg'],
] as const

export type Nutrient = typeof nutrients[number][0]
export type Nutrition = Partial<Record<Nutrient, number>>

export interface Recipe {
  id: string
  name: string
  description: string
  source: string
  link: string
  author: string
  image: string
  photoCredit: string
  servings: number
  prep: number
  cook: number
  marinate: number
  rest: number
  ingredients: string[]
  steps: string[]
  nutrition: Nutrition
  note: string
  favorite: boolean
}

export interface Book {
  revision: number
  recipes: Recipe[]
  shopping: Record<string, number>
  checked: string[]
}

export function totalTime(recipe: Recipe) {
  return recipe.prep + recipe.cook + recipe.marinate
}

export function duration(minutes: number) {
  if (minutes < 60) return minutes + ' min'
  const hours = Math.floor(minutes / 60)
  const extra = minutes % 60
  return hours + ' hr' + (extra ? ' ' + extra + ' min' : '')
}

export function scaledNutrition(nutrition: Nutrition, portions: number): Nutrition {
  const result: Nutrition = {}
  for (const [key] of nutrients) {
    const amount = nutrition[key]
    if (amount !== undefined) {
      result[key] = Math.round((amount * portions + Number.EPSILON) * 10000) / 10000
    }
  }
  return result
}

export function formatNutrient(value: number | undefined) {
  if (value === undefined) return '—'
  if (value > 0 && value < 0.01) return '<0.01'
  return value.toLocaleString('en-US', { maximumFractionDigits: 2 })
}

export function nutritionCsv(recipes: Recipe[]) {
  const header = [
    'Recipe', 'Source URL', 'Recipe yield (servings)', 'Portion (servings)',
    ...nutrients.map(([, label, unit]) => label + ' (' + unit + ')')
  ]
  const rows = recipes.map(recipe => [
    recipe.name, recipe.link, recipe.servings, 1,
    ...nutrients.map(([key]) => recipe.nutrition[key] ?? '')
  ])
  function encode(value: string | number) {
    if (typeof value === 'number' || value === '') return String(value)
    const safe = /^\s*[=+@-]/.test(value) ? "'" + value : value
    return '"' + safe.replaceAll('"', '""') + '"'
  }
  return [header, ...rows].map(row => row.map(encode).join(',')).join('\r\n') + '\r\n'
}
