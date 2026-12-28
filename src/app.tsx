import { render } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { BookOpen, Plus, ShoppingBasket } from 'lucide-preact'
import type { Book, Recipe } from './model.ts'
import { groceries } from './ingredients.ts'
import type { Library } from './ui.tsx'
import { RecipeBox } from './Library.tsx'
import { NutritionPanel } from './Nutrition.tsx'
import { Editor } from './Editor.tsx'
import { RecipePage } from './RecipePage.tsx'
import { PlanDialog, Shopping } from './Shopping.tsx'
import './styles.css'

type Overlay =
  | { kind: 'editor', recipe?: Recipe }
  | { kind: 'nutrition', recipe: Recipe, servings: number }
  | { kind: 'plan', recipes: Recipe[] }

function App() {
  const [book, setBook] = useState<Book>()
  const [route, setRoute] = useState(location.hash)
  const [modal, show] = useState<Overlay>()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const saving = useRef(false)
  const timeout = useRef(0)

  function notify(text: string) {
    clearTimeout(timeout.current)
    setNotice(text)
    timeout.current = window.setTimeout(() => setNotice(''), 2200)
  }

  useEffect(() => {
    async function read() {
      try {
        const response = await fetch('/api/book')
        if (!response.ok) throw new Error()
        setBook(await response.json())
      } catch {
        setError('Could not load the recipe book. Check that the local server is running.')
      }
    }
    function navigate() {
      setRoute(location.hash)
      show(undefined)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', navigate)
    void read()
    return () => window.removeEventListener('hashchange', navigate)
  }, [])

  async function save(next: Book) {
    if (saving.current) return false
    saving.current = true
    try {
      const response = await fetch('/api/book', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(next),
      })
      const result = await response.json()
      if (!response.ok) {
        setError(result.error || 'Could not save changes.')
        return false
      }
      setBook({ ...next, revision: result.revision })
      setError('')
      return true
    } catch {
      setError('Could not save. Check your connection to the local recipe server.')
      return false
    } finally {
      saving.current = false
    }
  }

  const shopping = route === '#/shopping'
  const recipe = book?.recipes.find(r => route === '#/recipe/' + r.id)
  useEffect(() => {
    document.title = (recipe?.name || (shopping ? 'Shopping list' : 'Recipe box')) + ' · Supper'
  }, [recipe?.name, shopping])

  if (!book) return <main class="page status" role="status">{error || 'Opening your recipe box…'}
    {error && <button class="button outline" onClick={() => location.reload()}>Try again</button>}
  </main>

  const library: Library = {
    book, save, notify,
    editor: recipe => show({ kind: 'editor', recipe }),
    nutrition: (recipe, servings = recipe.servings) => show({ kind: 'nutrition', recipe, servings }),
  }
  const plan = (recipes: Recipe[]) => show({ kind: 'plan', recipes })
  const close = () => show(undefined)
  const remaining = groceries(book).filter(row => !book.checked.includes(row.id)).length
  return <>
    <header class="site-header">
      <div class="page site-bar">
        <a href="#/" class="brand" aria-label="Supper home"><img src="/tomato.svg" alt=""/>Supper</a>
        <nav aria-label="Main">
          <a href="#/" aria-current={shopping ? undefined : 'page'}><BookOpen size={18}/> Recipes</a>
          <a href="#/shopping" aria-current={shopping ? 'page' : undefined}>
            <ShoppingBasket size={19}/> Shopping list {remaining > 0 && <span class="list-count">{remaining}</span>}
          </a>
        </nav>
        <button class="button primary add-recipe" onClick={() => library.editor()}><Plus size={18}/>Add recipe</button>
      </div>
    </header>
    {error && <div class="page error" role="alert">{error} <button class="text-button" onClick={() => location.reload()}>Reload</button></div>}
    {shopping ? <Shopping library={library} plan={plan} error={error}/>
      : recipe ? <RecipePage key={recipe.id + recipe.servings} recipe={recipe} library={library}/>
      : <RecipeBox library={library} plan={plan}/>}
    {modal?.kind === 'nutrition' && <NutritionPanel recipe={modal.recipe} count={modal.servings} close={close}/>}
    {modal?.kind === 'editor' && <Editor initial={modal.recipe} library={library} close={close} error={error}/>}
    {modal?.kind === 'plan' && <PlanDialog recipes={modal.recipes} library={library} close={close} error={error}/>}
    <div class={'toast' + (notice ? ' show' : '')} role="status">{notice}</div>
  </>
}

render(<App/>, document.getElementById('app')!)
