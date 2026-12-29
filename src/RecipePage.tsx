import { useState } from 'preact/hooks'
import { ArrowLeft, ArrowUpRight, Check, ChevronRight, Clock3, FileText, Pencil, Printer, ShoppingBasket, UsersRound } from 'lucide-preact'
import { duration, totalTime, type Recipe } from './model.ts'
import { scaleLine, updateList } from './ingredients.ts'
import { Macros } from './Nutrition.tsx'
import { Favorite, type Library, Photo, plural, recipeUrl, Source, Stepper } from './ui.tsx'
import { guides } from './RecipeGuide.tsx'

export function RecipePage({ recipe, library }: { recipe: Recipe, library: Library }) {
  const { book, save } = library
  const guide = guides.get(recipe.id)
  const [servings, setServings] = useState(book.shopping[recipe.id] || recipe.servings)
  const [done, setDone] = useState<string[]>([])
  const isListed = book.shopping[recipe.id] === servings

  function toggle(item: string) {
    setDone(list => list.includes(item) ? list.filter(x => x !== item) : [...list, item])
  }

  async function addToList() {
    if (isListed) {
      location.hash = '#/shopping'
      return
    }
    const shopping = { ...book.shopping, [recipe.id]: servings }
    if (await save(updateList(book, shopping))) {
      library.notify('Shopping list updated for ' + plural(servings) + '.')
    }
  }

  return <main class="page recipe-page">
    <div class="page-tools">
      <a class="back" href="#/"><ArrowLeft size={18}/> Recipe box</a>
      <div class="tool-group">
        <button class="icon-button" title="Print recipe" aria-label="Print recipe" onClick={() => window.print()}><Printer size={19}/></button>
        <button class="button outline edit" onClick={() => library.editor(recipe)}><Pencil size={17}/>Edit recipe</button>
      </div>
    </div>
    <div class="recipe-lead">
      <div class="lead-photo">
        <Photo recipe={recipe}/>
        <Favorite recipe={recipe} library={library}/>
      </div>
      <div class="lead-content">
        <div class="byline"><Source recipe={recipe}/>{recipe.link && <ArrowUpRight size={14}/>}
          {!!recipe.author && <span>by {recipe.author}</span>}
        </div>
        <h1>{recipe.name}</h1>
        {recipe.description && <p>{recipe.description}</p>}
        <div class="metadata">
          {totalTime(recipe) > 0 && <span><Clock3/>{duration(totalTime(recipe))} total</span>}
          <span><UsersRound/>{plural(recipe.servings)}</span>
        </div>
        <div class="timing">
          {recipe.prep > 0 && <span>Prep {duration(recipe.prep)}</span>}
          {recipe.marinate > 0 && <span>Marinate {duration(recipe.marinate)}</span>}
          {recipe.cook > 0 && <span>Cook {duration(recipe.cook)}</span>}
          {recipe.rest > 0 && <span>+ {duration(recipe.rest)} rest</span>}
        </div>
        <button class="nutrition-box" onClick={() => library.nutrition(recipe, servings)} aria-label="Open nutrition and portion calculator">
          <span class="spread"><b>Per serving</b><span>Calculate portion <ChevronRight size={15}/></span></span>
          <Macros nutrition={recipe.nutrition} />
        </button>
        {guide && <a class="guide-link" href={recipeUrl(recipe) + '/guide'}>
          <FileText size={21}/>
          <span>{guide.guideTitle}<small>{guide.method} · {plural(guide.servings)} · Printable PDF</small></span>
          <ChevronRight size={17}/>
        </a>}
      </div>
    </div>
    <div class="cook-layout">
      <section class="ingredient-section">
        <div class="spread">
          <h2>Ingredients</h2>
          <Stepper label="servings to cook" value={servings} change={count => { setServings(count); setDone([]) }}/>
        </div>
        <div class="spread info-line"><span>For {plural(servings)}</span>
          {servings !== recipe.servings && <button class="text-button" onClick={() => { setServings(recipe.servings); setDone([]) }}>Reset to {recipe.servings}</button>}
        </div>
        <ul class="ingredients">
          {recipe.ingredients.map((raw, i) => {
            const { name, quantity, note } = scaleLine(raw, servings / recipe.servings)
            const id = 'ing' + i
            return <li key={id}><label class="tick">
              <input type="checkbox" checked={done.includes(id)} onChange={() => toggle(id)}/>
              <span>{quantity && <b>{quantity} </b>}{name}{note && <span class="extra">, {note}</span>}</span>
            </label></li>
          })}
        </ul>
        <button class="button primary add-list" onClick={addToList}>
          {isListed ? <Check size={19}/> : <ShoppingBasket size={19}/>}
          {isListed ? 'View shopping list' : book.shopping[recipe.id] ? 'Update shopping list' : 'Add to shopping list'}
        </button>
      </section>
      <section class="method">
        <div class="spread">
          <h2>{guide && recipe.source ? recipe.source + ' method' : 'Method'}</h2>
          {!!done.length && <button class="text-button" onClick={() => setDone([])}>Reset checks</button>}
        </div>
        <ol>
          {recipe.steps.map((step, i) => {
            const key = 'step' + i
            const completed = done.includes(key)
            return <li key={key}>
              <button class="step-text" aria-pressed={completed} onClick={() => toggle(key)}>
                <span class="step-index">{completed ? <Check size={18}/> : i+1}</span>
                <span>{step}</span>
              </button>
            </li>
          })}
        </ol>
        {recipe.note && <div class="note"><h3>Kitchen notes</h3><p>{recipe.note}</p></div>}
      </section>
    </div>
    <div class="recipe-footer">
      {recipe.link && <a href={recipe.link} rel="noreferrer" target="_blank">Original recipe <ArrowUpRight size={15}/></a>}
      {recipe.photoCredit && <span>Photo by {recipe.photoCredit}</span>}
    </div>
  </main>
}
