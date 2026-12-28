import { useState } from 'preact/hooks'
import { Check, Clipboard, Plus, ShoppingBasket, Trash2, X } from 'lucide-preact'
import { aisles, groceries, updateList } from './ingredients.ts'
import type { Recipe } from './model.ts'
import { Dialog, type Library, Photo, plural, recipeUrl, Stepper } from './ui.tsx'

type PlanProps = { library: Library, recipes: Recipe[], close: () => void, error: string, includeAll: boolean }

export function PlanDialog({ library, recipes, close, error, includeAll }: PlanProps) {
  const { book } = library
  const [choices, setChoices] = useState(() => Object.fromEntries(recipes.map(recipe =>
    [recipe.id, book.shopping[recipe.id] ?? (includeAll ? recipe.servings : 0)]
  )))
  const shopping = { ...book.shopping }
  for (const [id, count] of Object.entries(choices)) {
    if (count) shopping[id] = count
    else delete shopping[id]
  }
  const rows = groceries({ ...book, shopping })
  function preset(single: boolean) {
    setChoices(Object.fromEntries(recipes.map(recipe => [recipe.id, single ? 1 : recipe.servings])))
  }
  async function apply() {
    if (await library.save(updateList(book, shopping))) {
      close()
      location.hash = '#/shopping'
    }
  }
  return <Dialog title="Plan your shop" close={close} error={error}>
    <p class="subtitle">Choose your recipes and how many servings to cook.</p>
    <div class="segment presets">
      <button aria-pressed={recipes.every(r => choices[r.id] === 1)} onClick={() => preset(true)}>One serving each</button>
      <button aria-pressed={recipes.every(r => choices[r.id] === r.servings)} onClick={() => preset(false)}>Full recipes</button>
    </div>
    {recipes.map(recipe => <div class="shopping-recipe choose" key={recipe.id}>
      <label class="tick">
        <input type="checkbox" checked={!!choices[recipe.id]} aria-label={'Include ' + recipe.name}
          onChange={event => setChoices({ ...choices, [recipe.id]: event.currentTarget.checked ? recipe.servings : 0 })}/>
        <Photo recipe={recipe}/>
        <div><b>{recipe.name}</b><span>{choices[recipe.id] ? plural(choices[recipe.id]) : 'Not on list'}</span></div>
      </label>
      {choices[recipe.id] > 0 && <Stepper label={recipe.name + ' servings'} value={choices[recipe.id]}
        change={n => setChoices({ ...choices, [recipe.id]: n })}/>}
    </div>)}
    <div class="dialog-actions">
      <span>{plural(rows.length, 'ingredient')}</span>
      <button class="button primary" disabled={!rows.length} onClick={() => void apply()}><ShoppingBasket size={18}/> Save list</button>
    </div>
  </Dialog>
}

export function Shopping({ library, plan, error }: {
  library: Library, plan: (recipes: Recipe[]) => void, error: string
}) {
  const { book, save } = library
  const [confirming, setConfirming] = useState(false)
  const [copyText, setCopyText] = useState('')
  const selected = book.recipes.filter(recipe => book.shopping[recipe.id])
  const rows = groceries(book)
  const remaining = rows.filter(row => !book.checked.includes(row.id))
  const groups = aisles.map(name => ({
    name, items: rows.filter(row => row.aisle === name),
  })).filter(group => group.items.length)

  async function copy() {
    const text = remaining.map(item => item.label + ' — ' + item.quantity + (item.optional ? ' (optional)' : '')).join('\n')
    try {
      await navigator.clipboard.writeText(text)
      library.notify('Copied ' + plural(remaining.length, 'item') + '.')
    } catch {
      setCopyText(text)
    }
  }

  function change(id: string, count: number) {
    const shopping = { ...book.shopping }
    if (count) shopping[id] = count
    else delete shopping[id]
    void save(updateList(book, shopping))
  }

  function toggle(id: string) {
    const checked = book.checked.includes(id)
      ? book.checked.filter(x => x !== id)
      : [...book.checked, id]
    void save({ ...book, checked })
  }

  const choose = () => plan(book.recipes)
  return <main class="page shopping-page">
    <div class="collection-tools">
      <h1>Shopping list</h1>
      {!!rows.length && <div class="tool-group">
        <button class="button outline" onClick={() => void copy()} disabled={!remaining.length}><Clipboard size={17}/>Copy unchecked</button>
        <button class="button outline" onClick={choose}><Plus size={18}/> Choose recipes</button>
      </div>}
    </div>
    {!rows.length ? <section class="empty">
      <img src="/basket.svg" width="146" height="110" alt=""/>
      <h2>What are you cooking?</h2>
      <p>Pick recipes and servings to combine their ingredients into one list.</p>
      {book.recipes.length
        ? <button class="button primary" onClick={choose}><ShoppingBasket size={18}/>Choose recipes</button>
        : <button class="button primary" onClick={() => library.editor()}><Plus size={18}/>Add a recipe</button>}
    </section> :
      <div class="shopping-layout">
        <aside class="menu">
          <h2>On the menu</h2>
          {selected.map(recipe => <div class="shopping-recipe" key={recipe.id}>
            <Photo recipe={recipe}/>
            <div><a href={recipeUrl(recipe)}>{recipe.name}</a>
              <Stepper value={book.shopping[recipe.id]} label={recipe.name + ' servings'} change={n => change(recipe.id, n)} suffix={book.shopping[recipe.id] === 1 ? ' serving' : ' servings'}/>
            </div>
            <button class="icon-button" aria-label={'Remove ' + recipe.name + ' from shopping list'} onClick={() => change(recipe.id, 0)}><X size={17}/></button>
          </div>)}
          <p class="help">Check off anything you already have. Adjusting servings updates the totals for you.</p>
          <button class="text-button" onClick={() => setConfirming(true)}><Trash2 size={16}/>Clear list</button>
        </aside>
        <section class="shopping-items">
          <div class="spread progress">
            <span>{!remaining.length && <Check size={18}/>} {remaining.length ? remaining.length + ' of ' + rows.length + ' left' : 'All set'}</span>
            {book.checked.length > 0 && <button class="text-button" onClick={() => void save({ ...book, checked: [] })}>Uncheck all</button>}
          </div>
          {groups.map(group => <section key={group.name}>
            <h2>{group.name}</h2>
            <ul>{group.items.map(row =>
              <li class="shopping-item" key={row.id}>
                <label class="tick">
                  <input type="checkbox" checked={book.checked.includes(row.id)} onChange={() => toggle(row.id)}/>
                  <span class="item-desc">{row.label}{row.optional && <small>Optional</small>}{row.shared && <small>Shared</small>}</span>
                  <b>{row.quantity}</b>
                </label>
              </li>
            )}</ul>
          </section>)}
        </section>
      </div>}
    {confirming && <Dialog title="Clear shopping list?" close={() => setConfirming(false)} error={error}>
      <p>Remove the ingredients and checked items from this list. Your recipes will stay saved.</p>
      <div class="dialog-actions">
        <button class="button outline" onClick={() => setConfirming(false)}>Cancel</button>
        <button class="button primary" onClick={async () => { if (await save(updateList(book, {}))) setConfirming(false) }}>Clear list</button>
      </div>
    </Dialog>}
    {copyText && <Dialog title="Copy your list" close={() => setCopyText('')}>
      <textarea readOnly rows={10} value={copyText} onFocus={e => e.currentTarget.select()}/>
    </Dialog>}
  </main>
}
