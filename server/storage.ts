import { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { nutrients, type Book, type Recipe } from '../src/model.ts'
import { starters } from './starters.ts'

const id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,99}$/)
const minutes = z.int().min(0).max(10080)
const servings = z.int().min(1).max(999)
const lines = z.array(z.string().trim().min(1).max(4000)).min(1).max(200)
const recipeSchema = z.strictObject({
  id,
  name: z.string().trim().min(1).max(140),
  source: z.string().max(140),
  author: z.string().max(140),
  link: z.union([z.literal(''), z.url({ protocol: /^https?$/ })]),
  description: z.string().max(1500),
  image: z.union([z.literal(''), z.literal('/photos/tuscan.jpg'), z.literal('/photos/lemon.jpg'),
    z.string().max(600000).regex(/^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/)]),
  photoCredit: z.string().max(160),
  servings,
  prep: minutes,
  cook: minutes,
  marinate: minutes,
  rest: minutes,
  ingredients: lines,
  steps: lines,
  nutrition: z.partialRecord(z.enum(nutrients.map(([key]) => key)), z.number().min(0).max(10000000)),
  note: z.string().max(4000),
  favorite: z.boolean(),
}) satisfies z.ZodType<Recipe>

export const bookSchema = z.strictObject({
  revision: z.int().nonnegative(),
  recipes: z.array(recipeSchema).max(1000),
  shopping: z.record(id, servings),
  checked: z.array(z.string().max(5000)).max(10000),
}).refine(data => {
  const ids = new Set(data.recipes.map(recipe => recipe.id))
  return ids.size === data.recipes.length && Object.keys(data.shopping).every(key => ids.has(key))
}, 'Check the recipes selected for the shopping list.') satisfies z.ZodType<Book>

// A single revision protects edits, favorites and the list together across open tabs.
export function openBook(path: string) {
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS book (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      revision INTEGER NOT NULL,
      contents TEXT NOT NULL CHECK (json_valid(contents))
    ) STRICT;
  `)
  const initial = bookSchema.parse({ revision: 0, recipes: starters, shopping: {}, checked: [] })
  db.prepare('INSERT OR IGNORE INTO book VALUES (1, 0, ?)').run(JSON.stringify(initial))
  const read = db.prepare('SELECT contents FROM book WHERE id = 1')
  const write = db.prepare('UPDATE book SET revision = revision + 1, contents = ? WHERE id = 1 AND revision = ?')
  return {
    read(): Book {
      const row = read.get() as { contents: string }
      return JSON.parse(row.contents)
    },
    save(book: Book): Book | null {
      const next = { ...book, revision: book.revision + 1 }
      const result = write.run(JSON.stringify(next), book.revision)
      return result.changes === 1 ? next : null
    },
    close() { db.close() },
  }
}
