import type { ComponentChildren } from 'preact'
import { useEffect, useRef } from 'preact/hooks'
import { Heart, Minus, Plus, Utensils, X } from 'lucide-preact'
import type { Book, Recipe } from './model.ts'

export type Library = {
  book: Book
  save: (book: Book) => Promise<boolean>
  editor: (recipe?: Recipe) => void
  nutrition: (recipe: Recipe, servings?: number) => void
  notify: (message: string) => void
}

export function Photo({ recipe }: { recipe: Recipe }) {
  if (!recipe.image) return <div class="placeholder"><Utensils size={40}/></div>
  return <img src={recipe.image} alt="" class={'food ' + recipe.id} />
}

export function Favorite({ recipe, library }: { recipe: Recipe, library: Library }) {
  const text = recipe.favorite ? 'Remove from favorites' : 'Add to favorites'
  return <button type="button" class="favorite icon-button" aria-pressed={recipe.favorite}
    aria-label={text + ' — ' + recipe.name} title={text} onClick={() => {
      const recipes = library.book.recipes.map(r => r.id === recipe.id ? { ...r, favorite: !r.favorite } : r)
      void library.save({ ...library.book, recipes })
    }}>
    <Heart size={20} fill={recipe.favorite ? 'currentColor' : 'none'} />
  </button>
}

export function Stepper({ value, change, label, min = 1, max = 999, suffix = '' }: {
  value: number, change: (value: number) => void, label: string, min?: number, max?: number, suffix?: string
}) {
  return <div class="stepper" role="group" aria-label={label}>
    <button type="button" aria-label={'Decrease ' + label} disabled={value <= min} onClick={() => change(value - 1)}><Minus size={16}/></button>
    <output>{value}{suffix}</output>
    <button type="button" aria-label={'Increase ' + label} disabled={value >= max} onClick={() => change(value + 1)}><Plus size={16}/></button>
  </div>
}

export function Dialog({ title, close, children, className = '', error = '' }: {
  title: string, close: () => void, children: ComponentChildren, className?: string, error?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} aria-labelledby="modal-title" class={className}
      onCancel={event => { event.preventDefault(); close() }}
      onClick={event => { if (event.target === ref.current && className !== 'editor-dialog') close() }}>
    <div class="dialog-inner">
      <div class="dialog-title">
        <h2 id="modal-title">{title}</h2>
        <button type="button" class="icon-button" onClick={close} aria-label="Close"><X size={21}/></button>
      </div>
      {error && <p class="error" role="alert">{error}</p>}
      {children}
    </div>
  </dialog>
}

export function recipeUrl(recipe: Recipe) {
  return '#/recipe/' + recipe.id
}

export function plural(count: number, word = 'serving') {
  return count + ' ' + word + (count === 1 ? '' : 's')
}

export function Source({ recipe }: { recipe: Recipe }) {
  const name = recipe.source || (recipe.link ? new URL(recipe.link).hostname.replace(/^www\./,'') : 'My kitchen')
  return recipe.link ? <a class="source" href={recipe.link} target="_blank" rel="noreferrer">{name}</a> : <span>{name}</span>
}
