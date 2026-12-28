import { useState } from 'preact/hooks'
import { ArrowRight, Clock3, Download, Heart, Search, ShoppingBasket, UsersRound, X } from 'lucide-preact'
import { duration, totalTime, type Recipe } from './model.ts'
import { Favorite, type Library, Photo, plural, recipeUrl } from './ui.tsx'
import { Macros } from './Nutrition.tsx'
import { groceries } from './ingredients.ts'

function RecipeCard({ recipe, library }: { recipe: Recipe, library: Library }) {
  return <article class="recipe-card">
    <a class="card-link" href={recipeUrl(recipe)} aria-label={'Open ' + recipe.name}>
      <div class="card-photo"><Photo recipe={recipe} /></div>
      <div class="card-info">
        <div class="metadata">
          {totalTime(recipe) > 0 && <span><Clock3 />{duration(totalTime(recipe))}</span>}
          <span><UsersRound />{plural(recipe.servings)}</span>
          <span class="source-name">{recipe.source || 'My kitchen'}</span>
        </div>
        <h2>{recipe.name}<ArrowRight class="go" size={23}/></h2>
      </div>
    </a>
    <Favorite recipe={recipe} library={library} />
    <button type="button" class="card-macros" onClick={() => library.nutrition(recipe)}
        aria-label={'Nutrition per serving for ' + recipe.name} title="Calculate a portion and see all nutrients">
      <Macros nutrition={recipe.nutrition} />
    </button>
  </article>
}

function SharedIngredients({ recipes, plan }: { recipes: Recipe[], plan: (recipes: Recipe[]) => void }) {
  if (recipes.length !== 2) return null
  const shopping = Object.fromEntries(recipes.map(recipe => [recipe.id, recipe.servings]))
  const shared = groceries({ recipes, shopping }).filter(item => item.shared)
  if (!shared.length) return null
  const text = new Intl.ListFormat('en', { type: 'conjunction' }).format(shared.map(row => row.label.toLowerCase()))
  return <aside class="shared">
    <img src="/basket.svg" width="104" height="80" alt=""/>
    <div>
      <h2>{shared.length === 1 ? 'One shared ingredient' : shared.length + ' shared ingredients'}</h2>
      <p>{text.charAt(0).toUpperCase() + text.slice(1)}.</p>
    </div>
    <button class="button outline" onClick={() => plan(recipes)}><ShoppingBasket size={18}/> Shop both recipes</button>
  </aside>
}

export function RecipeBox({ library, plan }: { library: Library, plan: (recipes: Recipe[]) => void }) {
  const [query, setQuery] = useState('')
  const [favorites, setFavorites] = useState(false)
  const words = query.trim().toLowerCase().split(/\s+/)
  const recipes = library.book.recipes.filter(recipe => {
    const text = [recipe.name, recipe.source, recipe.description, ...recipe.ingredients].join(' ').toLowerCase()
    return (!favorites || recipe.favorite) && words.every(word => text.includes(word))
  })
  return <main class="page collection">
    <div class="collection-tools">
      <h1>Recipe box</h1>
      <div class="filters">
        <div class="search">
          <Search size={19}/>
          <input aria-label="Search recipes or ingredients" placeholder="Search recipes or ingredients" type="search"
            value={query} onInput={e => setQuery(e.currentTarget.value)} />
          {query && <button class="icon-button" onClick={() => setQuery('')} aria-label="Clear search"><X size={17}/></button>}
        </div>
        <button class="button outline filter" aria-label="Favorites" aria-pressed={favorites} onClick={() => setFavorites(!favorites)}>
          <Heart size={18} fill={favorites ? 'currentColor' : 'none'}/><span>Favorites</span>
        </button>
      </div>
    </div>
    {recipes.length > 0 ? <>
      <div class="recipes-grid">
        {recipes.map(recipe => <RecipeCard key={recipe.id} recipe={recipe} library={library}/>)}
      </div>
      <SharedIngredients recipes={recipes} plan={plan}/>
    </> : <section class="empty">
      {favorites ? <Heart size={33}/> : <Search size={33}/>}
      <h2>{favorites && !query ? 'No favorites yet' : 'No recipes found'}</h2>
      <p>{favorites && !query ? 'Tap the heart on a recipe to save it here.' : 'Try a different name or ingredient.'}</p>
      <button class="button outline" onClick={() => { setQuery(''); setFavorites(false) }}>Show all recipes</button>
    </section>}
    <div class="collection-end">
      <span>Nutrition estimates per serving, before sides.</span>
      <a href="/api/nutrition.csv" download><Download size={16}/> Export nutrition CSV</a>
    </div>
  </main>
}
