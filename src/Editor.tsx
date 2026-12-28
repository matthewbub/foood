import { useState } from 'preact/hooks'
import { ImagePlus, Trash2 } from 'lucide-preact'
import { nutrients, type Nutrition, type Recipe } from './model.ts'
import { updateList } from './ingredients.ts'
import { Dialog, type Library, recipeUrl } from './ui.tsx'

const empty: Recipe = {
  name: '', source: '', link: '', author: '', image: '', description: '', photoCredit: '',
  id: '', servings: 2, prep: 0, cook: 0, rest: 0, marinate: 0, ingredients: [],
  steps: [], nutrition: {}, favorite: false, note: '',
}

async function readPhoto(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a JPG, PNG or WebP image.')
  }
  const bitmap = await createImageBitmap(file)
  const ratio = Math.min(1200 / bitmap.width, 1200 / bitmap.height, 1)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * ratio))
  canvas.height = Math.max(1, Math.round(bitmap.height * ratio))
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  for (const quality of [0.85, 0.72, 0.5]) {
    const data = canvas.toDataURL('image/jpeg', quality)
    if (data.length <= 600000) return data
  }
  throw new Error('Try a smaller image.')
}

export function Editor({ library, initial, close, error }: {
  library: Library, initial?: Recipe, close: () => void, error: string
}) {
  const { book, save, notify } = library
  const recipe = initial ?? empty
  const [image, setImage] = useState(recipe.image)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [deleting, setDeleting] = useState(false)

  async function upload(file: File) {
    setBusy(true)
    setMessage('')
    try {
      setImage(await readPhoto(file))
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not read this photo.')
    } finally {
      setBusy(false)
    }
  }

  async function submit(form: HTMLFormElement) {
    const data = new FormData(form)
    const text = (key: string) => String(data.get(key) ?? '').trim()
    const number = (key: string) => Number(text(key))
    const lines = (key: string) => text(key).split('\n').map(line => line.trim()).filter(Boolean)
    const nutrition: Nutrition = {}
    for (const [key] of nutrients) {
      if (text(key) !== '') nutrition[key] = number(key)
    }
    const next: Recipe = {
      ...recipe, id: recipe.id || crypto.randomUUID(),
      name: text('name'), description: text('description'), link: text('link'),
      author: text('author'), source: text('source'), image,
      photoCredit: image === recipe.image ? recipe.photoCredit : '',
      servings: number('servings'), prep: number('prep'), cook: number('cook'),
      marinate: number('marinate'), rest: number('rest'),
      ingredients: lines('ingredients'), steps: lines('steps'), note: text('note'), nutrition,
    }
    if (!next.name || !next.ingredients.length || !next.steps.length) {
      setMessage('Add a title, at least one ingredient and one cooking step.')
      return
    }
    if (next.link && !/^https?:\/\//i.test(next.link)) {
      setMessage('Use a source link starting with https:// or http://.')
      return
    }
    setBusy(true)
    const recipes = initial ? book.recipes.map(r => r.id === next.id ? next : r) : [next, ...book.recipes]
    const saved = await save(updateList({ ...book, recipes }, book.shopping))
    setBusy(false)
    if (saved) {
      close()
      location.hash = recipeUrl(next)
      notify(initial ? 'Recipe updated' : 'Recipe saved')
    }
  }

  async function remove() {
    const recipes = book.recipes.filter(r => r.id !== recipe.id)
    const shopping = { ...book.shopping }
    delete shopping[recipe.id]
    setBusy(true)
    if (await save(updateList({ ...book, recipes }, shopping))) {
      close()
      location.hash = '#/'
      notify('Recipe removed')
    } else setBusy(false)
  }

  const nutrientInputs = nutrients.map(([key, label, unit]) => <label key={key}>{label} ({unit})
    <input name={key} type="number" inputMode="decimal" min="0" max="10000000" step="any"
      placeholder="—" defaultValue={recipe.nutrition[key] ?? ''}/>
  </label>)
  return <Dialog className="editor-dialog" title={initial ? 'Edit recipe' : 'Add a recipe'} close={close}>
    <form onSubmit={event => { event.preventDefault(); void submit(event.currentTarget) }}>
      <div class="fields">
        <label>Recipe name<input name="name" defaultValue={recipe.name} required maxLength={140} placeholder="Name your dish"/></label>
        <div class="photo-entry">
          {image && <img src={image} alt="Current recipe"/>}
          <label class="button outline upload"><ImagePlus size={17}/>{image ? 'Change photo' : 'Add photo'}
            <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e => {
              const file = e.currentTarget.files?.[0]
              if (file) void upload(file)
            }}/>
          </label>
          {image && <button type="button" class="text-button" onClick={() => setImage('')}>Remove photo</button>}
        </div>
        <label>Description<textarea rows={2} name="description" maxLength={1500} defaultValue={recipe.description}/></label>
        <div class="fields three">
          <label>Servings<input type="number" min="1" max="999" required name="servings" defaultValue={recipe.servings}/></label>
          <label>Prep (min)<input type="number" min="0" max="10080" name="prep" defaultValue={recipe.prep}/></label>
          <label>Cook (min)<input type="number" min="0" max="10080" name="cook" defaultValue={recipe.cook}/></label>
        </div>
        <div class="fields two">
          <label>Marinate (min)<input type="number" min="0" max="10080" name="marinate" defaultValue={recipe.marinate}/></label>
          <label>Extra rest (min)<input type="number" min="0" max="10080" name="rest" defaultValue={recipe.rest}/></label>
        </div>
        <label>Ingredients <span class="hint">One per line. Start with an amount to scale servings.</span>
          <textarea name="ingredients" rows={5} required defaultValue={recipe.ingredients.join('\n')} placeholder={'2 cups spinach\n1 tbsp olive oil'}/>
        </label>
        <label>Method <span class="hint">One step per line.</span>
          <textarea name="steps" rows={5} required defaultValue={recipe.steps.join('\n')}/>
        </label>
        <label>Kitchen notes<textarea rows={2} name="note" maxLength={4000} defaultValue={recipe.note}/></label>
        <fieldset>
          <legend>Nutrition per serving</legend>
          <p class="help">Use estimates for one serving. Leave unknown values blank. Ingredient changes won’t recalculate these numbers.</p>
          <div class="fields two">{nutrientInputs.slice(0,4)}</div>
          <details><summary>More nutrients</summary><div class="fields two">{nutrientInputs.slice(4)}</div></details>
        </fieldset>
        <div class="fields two">
          <label>Source<input name="source" maxLength={140} defaultValue={recipe.source} placeholder="My kitchen"/></label>
          <label>Author<input name="author" maxLength={140} defaultValue={recipe.author}/></label>
        </div>
        <label>Source link<input name="link" type="url" placeholder="https://" defaultValue={recipe.link}/></label>
        {initial && !deleting && <button type="button" class="text-button danger" onClick={() => setDeleting(true)}><Trash2 size={16}/>Delete recipe</button>}
        {initial && deleting && <div class="delete-panel">
          <p>Delete this recipe and remove it from the shopping list?</p>
          <button type="button" class="button outline" onClick={() => setDeleting(false)}>Keep recipe</button>
          <button type="button" class="button danger" disabled={busy} onClick={() => void remove()}>Yes, delete</button>
        </div>}
      </div>
      <div class="editor-bottom">
        {(message || error) && <p class="error" role="alert">{message || error}</p>}
        <div class="dialog-actions">
          <button type="button" class="button outline" onClick={close}>Cancel</button>
          <button class="button primary" type="submit" disabled={busy}>{initial ? 'Save changes' : 'Save recipe'}</button>
        </div>
      </div>
    </form>
  </Dialog>
}
