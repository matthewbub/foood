import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { starters } from '../server/starters.ts'
import { bookSchema, openBook } from '../server/storage.ts'
import { groceries, scaleLine, updateList } from '../src/ingredients.ts'
import { nutritionCsv, scaledNutrition, totalTime, type Book } from '../src/model.ts'

const [tuscan, lemon] = starters
const both = { [tuscan.id]: 4, [lemon.id]: 6 }
const book: Book = { revision: 0, recipes: starters, shopping: both, checked: [] }

test('published servings, timing and macro estimates', () => {
  assert.deepEqual(starters.map(r => [r.servings, totalTime(r), r.nutrition.calories, r.nutrition.protein, r.nutrition.carbs, r.nutrition.fat]),
    [[4,45,502,50,4,30], [6,48,268.8,32.8,4.8,13.1]])
  assert.equal(lemon.marinate, 30)
  assert.equal(lemon.rest, 5)
  assert.equal(scaledNutrition(tuscan.nutrition, 0.5).protein, 25)
  assert.equal(scaledNutrition(tuscan.nutrition, 4).calories, 2008)
  assert.equal(scaledNutrition(lemon.nutrition, 1.5).protein, 49.2)
  assert.equal(scaledNutrition(lemon.nutrition, 1.5).calories, 403.2)
  assert.equal(scaledNutrition(lemon.nutrition, 0.25).transFat, 0.005)
  assert.equal(scaledNutrition(tuscan.nutrition, 1).transFat, 0)
  assert.equal(scaledNutrition(tuscan.nutrition, 1).vitaminC, undefined)
})

test('one serving works for fractions and leaves unmeasured ingredients alone', () => {
  assert.equal(scaleLine('1/2 cup heavy cream', 0.25).quantity, '2 tbsp')
  assert.equal(scaleLine('1½ cups cherry tomatoes, halved', 0.25).quantity, '6 tbsp')
  assert.equal(scaleLine('3 cups baby spinach', 0.25).quantity, '¾ cup')
  assert.equal(scaleLine('3 cloves garlic', 0.25).quantity, '¾ clove')
  assert.equal(scaleLine('1 1/2 tsp Italian seasoning', 1/6).quantity, '¼ tsp')
  assert.equal(scaleLine('1/0 tsp paprika', 0.5).quantity, '')
  assert.equal(scaleLine('Kosher salt, to taste', 0.25).quantity, '')
  assert.equal(scaleLine('2–3 limes', 0.5).name, '2–3 limes')
})

test('combines measures for the shopping list and reopens changed quantities', () => {
  const list = groceries(book)
  const find = (name: string) => list.find(item => item.label === name)!
  assert.equal(list.length, 15)
  assert.equal(list.filter(item => item.shared).length, 6)
  assert.equal(find('Chicken breasts').quantity, '3½–4 lb')
  assert.equal(find('Extra virgin olive oil').quantity, '7 tbsp')
  assert.equal(find('Garlic').quantity, '8 cloves')
  assert.equal(find('Lemon').quantity, '2 + wedges')
  assert.equal(find('Red pepper flakes').optional, true)
  assert.equal(find('Heavy cream').quantity, '½ cup')
  const checked = [find('Garlic').id, find('Dried oregano').id]
  const changed = updateList({ ...book, checked }, { [tuscan.id]: 4 })
  assert.deepEqual(changed.checked, [find('Dried oregano').id])
  assert.deepEqual(updateList(changed, {}).checked, [])
})

test('nutrition CSV keeps zeroes, empty fields and neutralizes spreadsheet formulas', () => {
  const lines = nutritionCsv([...starters, { ...tuscan, name: '=A1,"this"' }]).split('\r\n')
  assert.ok(lines[0].includes('Protein (g)'))
  assert.ok(lines[1].includes(',4,1,502,50,4,30,15,,,0,1,3,767,208,927,169,1,,,1'))
  assert.ok(lines[2].includes(',6,1,268.8,32.8,4.8,13.1,2.1,7.7,1.6,0.02,1.4,1,181,96.8,642.6,33.5,1.2,322,25,'))
  assert.ok(lines[3].startsWith('"\'=A1,""this"""'))
})

test('seeds once and persists changes through reopening SQLite, rejecting stale state', () => {
  const directory = mkdtempSync(join(tmpdir(), 'supper-'))
  try {
    const path = join(directory, 'recipes.sqlite')
    const db = openBook(path)
    const snapshot = db.read()
    assert.deepEqual(snapshot.recipes, starters)
    snapshot.recipes[0].favorite = true
    const saved = db.save({ ...snapshot, shopping: both })
    assert.equal(saved?.revision, 1)
    assert.equal(db.save(snapshot), null)
    db.close()
    const reopened = openBook(path)
    assert.deepEqual(reopened.read(), saved)
    reopened.close()
  } finally {
    rmSync(directory, { recursive: true })
  }
})

test('invalid portions, URLs, negative nutrients and duplicate recipes cannot be saved', () => {
  for (const edit of [{link:'javascript:noop()'}, {servings:0}, {nutrition:{protein:-1}}, {nutrition:{sodium:'200 mg'}}]) {
    assert.equal(bookSchema.safeParse({ ...book, recipes: [{...tuscan,...edit}, lemon] }).success, false)
  }
  assert.equal(bookSchema.safeParse({ ...book, recipes: [...starters, lemon] }).success, false)
  assert.equal(bookSchema.safeParse({ ...book, shopping: { unknown: 2 } }).success, false)
  assert.equal(bookSchema.safeParse(book).success, true)
})
