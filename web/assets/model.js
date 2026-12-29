// Nutrient keys in display order: [key, label, unit].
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
]

export function totalTime(recipe) {
  return recipe.prep + recipe.cook + recipe.marinate
}

export function duration(minutes) {
  if (minutes < 60) return minutes + ' min'
  const hours = Math.floor(minutes / 60)
  const extra = minutes % 60
  return hours + ' hr' + (extra ? ' ' + extra + ' min' : '')
}

export function scaledNutrition(nutrition, portions) {
  const result = {}
  for (const [key] of nutrients) {
    const amount = nutrition[key]
    if (amount !== undefined) {
      result[key] = Math.round((amount * portions + Number.EPSILON) * 10000) / 10000
    }
  }
  return result
}

export function formatNutrient(value) {
  if (value === undefined) return '—'
  if (value > 0 && value < 0.01) return '<0.01'
  return value.toLocaleString('en-US', { maximumFractionDigits: 2 })
}

export function recipeUrl(recipe) {
  return '#/recipe/' + recipe.id
}

export function plural(count, word = 'serving') {
  return count + ' ' + word + (count === 1 ? '' : 's')
}
