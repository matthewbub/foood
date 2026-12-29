import { icon } from './icons.js'
import { guides } from './guides.js'
import { aisles, groceries, scaleLine, updateList } from './ingredients.js'
import {
  duration, formatNutrient, nutrients, plural, recipeUrl, scaledNutrition, totalTime,
} from './model.js'

// ---------- DOM helpers ----------

const properties = new Set(['value', 'checked', 'disabled', 'readOnly', 'required'])

// h('a', { class: 'back', href: '#/' }, icon('arrow-left', 18), ' Recipe box')
function h(tag, props, ...children) {
  const el = document.createElement(tag)
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null) continue
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value)
    else if (properties.has(key)) el[key] = value
    else if (key.startsWith('aria-')) el.setAttribute(key, String(value))
    else if (value === true) el.setAttribute(key, '')
    else if (value !== false) el.setAttribute(key, value)
  }
  el.append(...nodes(children))
  return el
}

function nodes(children) {
  return children.flat(Infinity).filter(child => child !== null && child !== undefined && child !== false && child !== '')
    .map(child => child instanceof Node ? child : String(child))
}

function signature(el) {
  const label = el.getAttribute('aria-label') ?? el.getAttribute('name')
  return el.tagName + '|' + (label ?? (el.closest('label') ?? el).textContent.trim())
}

// Redraw part of the page without dropping keyboard focus or the caret.
function keepFocus(scope, redraw) {
  const active = document.activeElement
  const wanted = active && active !== document.body && scope().contains(active) ? signature(active) : null
  let caret = null
  try { if (wanted && active.selectionStart != null) caret = [active.selectionStart, active.selectionEnd] } catch {}
  redraw()
  if (!wanted || active.isConnected) return
  const next = [...scope().querySelectorAll(wanted.split('|')[0])].find(el => signature(el) === wanted)
  if (!next || next.disabled) return
  next.focus({ preventScroll: true })
  try { if (caret) next.setSelectionRange(caret[0], caret[1]) } catch {}
}

// ---------- App state ----------

const root = document.getElementById('app')
const state = { book: undefined, route: location.hash, error: '', view: {} }
let lastSaved
let pending = Promise.resolve(true)
let batch = 0
let modal = null
let noticeTimer = 0
let shell = null

function notify(text) {
  clearTimeout(noticeTimer)
  shell.toast.textContent = text
  shell.toast.className = 'toast show'
  noticeTimer = setTimeout(() => {
    shell.toast.textContent = ''
    shell.toast.className = 'toast'
  }, 2200)
}

function setError(text) {
  state.error = text
  if (!shell) return render()
  const next = errorBanner()
  shell.error.replaceWith(next)
  shell.error = next
  modal?.onError(text)
}

function setBook(book) {
  state.book = book
  render()
}

// Apply rapid taps immediately, but write each revision in order. On failure,
// roll back dependent edits together rather than overwriting another tab.
function save(next) {
  const currentBatch = batch
  setBook({ ...next, revision: next.revision + 1 })
  pending = pending.then(async () => {
    if (currentBatch !== batch) return false
    try {
      const response = await fetch('/api/book', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(next),
      })
      const result = await response.json()
      if (response.ok) {
        lastSaved = { ...next, revision: result.revision }
        setError('')
        return true
      }
      setError(result.error || 'Could not save changes.')
    } catch {
      setError('Could not save. Check your connection to the local recipe server.')
    }
    batch++
    setBook(lastSaved)
    return false
  })
  return pending
}

async function load() {
  try {
    const response = await fetch('/api/book')
    if (!response.ok) throw new Error()
    lastSaved = await response.json()
    setBook(lastSaved)
  } catch {
    setError('Could not load the recipe book. Check that the local server is running.')
  }
}

window.addEventListener('hashchange', () => {
  state.route = location.hash
  state.view = {}
  modal?.close()
  render()
  window.scrollTo(0, 0)
})

// ---------- Shared pieces ----------

function photo(recipe) {
  if (!recipe.image) return h('div', { class: 'placeholder' }, icon('utensils', 40))
  return h('img', { src: recipe.image, alt: '', class: 'food ' + recipe.id })
}

function favorite(recipe) {
  const text = recipe.favorite ? 'Remove from favorites' : 'Add to favorites'
  return h('button', {
    type: 'button', class: 'favorite icon-button', 'aria-pressed': recipe.favorite,
    'aria-label': text + ' — ' + recipe.name, title: text,
    onclick: () => {
      const recipes = state.book.recipes.map(r => r.id === recipe.id ? { ...r, favorite: !r.favorite } : r)
      void save({ ...state.book, recipes })
    },
  }, icon('heart', 20, { fill: recipe.favorite ? 'currentColor' : 'none' }))
}

function stepper({ value, change, label, min = 1, max = 999, suffix = '' }) {
  return h('div', { class: 'stepper', role: 'group', 'aria-label': label },
    h('button', { type: 'button', 'aria-label': 'Decrease ' + label, disabled: value <= min, onclick: () => change(value - 1) }, icon('minus', 16)),
    h('output', null, value, suffix),
    h('button', { type: 'button', 'aria-label': 'Increase ' + label, disabled: value >= max, onclick: () => change(value + 1) }, icon('plus', 16)),
  )
}

function source(recipe) {
  const name = recipe.source || (recipe.link ? new URL(recipe.link).hostname.replace(/^www\./, '') : 'My kitchen')
  return recipe.link
    ? h('a', { class: 'source', href: recipe.link, target: '_blank', rel: 'noreferrer' }, name)
    : h('span', null, name)
}

const summary = [
  ['calories', 'flame', 'Calories', ''],
  ['protein', 'beef', 'Protein', 'g'],
  ['carbs', 'wheat', 'Carbs', 'g'],
  ['fat', 'droplet', 'Fat', 'g'],
]

function macros(nutrition) {
  if (!Object.keys(nutrition).length) return h('span', { class: 'missing' }, 'No nutrition information yet')
  return h('span', { class: 'macros' }, summary.map(([key, shape, label, unit]) =>
    h('span', { class: 'metric ' + key },
      h('span', { class: 'number' }, icon(shape, 18), formatNutrient(nutrition[key]), nutrition[key] !== undefined && unit),
      h('span', { class: 'nutrient-label' }, label),
    )))
}

// One modal at a time. `draw` fills the body and may be called again to redraw it.
function openDialog({ title, className = '', showError = true, draw }) {
  modal?.close()
  const errorSlot = h('p', { class: 'error', role: 'alert' })
  const body = h('div', { class: 'dialog-body', style: 'display: contents' })
  const dialog = h('dialog', { 'aria-labelledby': 'modal-title', class: className },
    h('div', { class: 'dialog-inner' },
      h('div', { class: 'dialog-title' },
        h('h2', { id: 'modal-title' }, title),
        h('button', { type: 'button', class: 'icon-button', 'aria-label': 'Close', onclick: () => self.close() }, icon('x', 21)),
      ),
      showError && errorSlot,
      body,
    ))
  const self = {
    dialog, body,
    listeners: [],
    close() {
      if (modal !== self) return
      modal = null
      dialog.close()
      dialog.remove()
    },
    onError(text) {
      errorSlot.textContent = text
      errorSlot.hidden = !text
      for (const listener of self.listeners) listener(text)
    },
    redraw() {
      keepFocus(() => dialog, () => body.replaceChildren(...nodes([draw(self)])))
    },
  }
  dialog.addEventListener('cancel', event => { event.preventDefault(); self.close() })
  dialog.addEventListener('click', event => {
    if (event.target === dialog && className !== 'editor-dialog') self.close()
  })
  modal = self
  self.onError(state.error)
  body.replaceChildren(...nodes([draw(self)]))
  root.insertBefore(dialog, shell.toast)
  dialog.showModal()
  return self
}

// ---------- Recipe box ----------

function recipeCard(recipe) {
  return h('article', { class: 'recipe-card' },
    h('a', { class: 'card-link', href: recipeUrl(recipe), 'aria-label': 'Open ' + recipe.name },
      h('div', { class: 'card-photo' }, photo(recipe)),
      h('div', { class: 'card-info' },
        h('div', { class: 'metadata' },
          totalTime(recipe) > 0 && h('span', null, icon('clock-3'), duration(totalTime(recipe))),
          h('span', null, icon('users-round'), plural(recipe.servings)),
          h('span', { class: 'source-name' }, recipe.source || 'My kitchen'),
        ),
        h('h2', null, recipe.name, icon('arrow-right', 23, { class: 'lucide lucide-arrow-right go' })),
      ),
    ),
    favorite(recipe),
    h('button', {
      type: 'button', class: 'card-macros', onclick: () => nutritionPanel(recipe, recipe.servings),
      'aria-label': 'Nutrition per serving for ' + recipe.name, title: 'Calculate a portion and see all nutrients',
    }, macros(recipe.nutrition)),
  )
}

function sharedIngredients(recipes) {
  if (recipes.length !== 2) return null
  const shopping = Object.fromEntries(recipes.map(recipe => [recipe.id, recipe.servings]))
  const shared = groceries({ recipes, shopping }).filter(item => item.shared)
  if (!shared.length) return null
  const text = new Intl.ListFormat('en', { type: 'conjunction' }).format(shared.map(row => row.label.toLowerCase()))
  return h('aside', { class: 'shared' },
    h('img', { src: '/basket.svg', width: 104, height: 80, alt: '' }),
    h('div', null,
      h('h2', null, shared.length === 1 ? 'One shared ingredient' : shared.length + ' shared ingredients'),
      h('p', null, text.charAt(0).toUpperCase() + text.slice(1) + '.'),
    ),
    h('button', { class: 'button outline', onclick: () => planDialog(recipes, true) }, icon('shopping-basket', 18), ' Shop both recipes'),
  )
}

function recipeBox() {
  const view = state.view
  const query = view.query || ''
  const favorites = !!view.favorites
  const show = changes => { Object.assign(view, changes); render() }
  const words = query.trim().toLowerCase().split(/\s+/)
  const recipes = state.book.recipes.filter(recipe => {
    const text = [recipe.name, recipe.source, recipe.description, ...recipe.ingredients].join(' ').toLowerCase()
    return (!favorites || recipe.favorite) && words.every(word => text.includes(word))
  })
  return h('main', { class: 'page collection' },
    h('div', { class: 'collection-tools' },
      h('h1', null, 'Recipe box'),
      h('div', { class: 'filters' },
        h('div', { class: 'search' },
          icon('search', 19),
          h('input', {
            'aria-label': 'Search recipes or ingredients', placeholder: 'Search recipes or ingredients', type: 'search',
            value: query, oninput: event => show({ query: event.currentTarget.value }),
          }),
          query && h('button', { class: 'icon-button', onclick: () => show({ query: '' }), 'aria-label': 'Clear search' }, icon('x', 17)),
        ),
        h('button', { class: 'button outline filter', 'aria-label': 'Favorites', 'aria-pressed': favorites, onclick: () => show({ favorites: !favorites }) },
          icon('heart', 18, { fill: favorites ? 'currentColor' : 'none' }), h('span', null, 'Favorites')),
      ),
    ),
    recipes.length > 0 ? [
      h('div', { class: 'recipes-grid' }, recipes.map(recipeCard)),
      sharedIngredients(recipes),
    ] : h('section', { class: 'empty' },
      icon(favorites ? 'heart' : 'search', 33),
      h('h2', null, favorites && !query ? 'No favorites yet' : 'No recipes found'),
      h('p', null, favorites && !query ? 'Tap the heart on a recipe to save it here.' : 'Try a different name or ingredient.'),
      h('button', { class: 'button outline', onclick: () => show({ query: '', favorites: false }) }, 'Show all recipes'),
    ),
    h('div', { class: 'collection-end' },
      h('span', null, 'Nutrition estimates per serving, before sides.'),
      h('a', { href: '/api/nutrition.csv', download: true }, icon('download', 16), ' Export nutrition CSV'),
    ),
  )
}

// ---------- One recipe ----------

function recipePage(recipe) {
  const book = state.book
  const guide = guides.get(recipe.id)
  const key = recipe.id + recipe.servings
  if (state.view.key !== key) state.view = { key, servings: book.shopping[recipe.id] || recipe.servings, done: [] }
  const view = state.view
  const { servings, done } = view
  const isListed = book.shopping[recipe.id] === servings
  const show = changes => { Object.assign(view, changes); render() }
  const toggle = item => show({ done: done.includes(item) ? done.filter(x => x !== item) : [...done, item] })

  async function addToList() {
    if (isListed) {
      location.hash = '#/shopping'
      return
    }
    const shopping = { ...state.book.shopping, [recipe.id]: servings }
    if (await save(updateList(state.book, shopping))) {
      notify('Shopping list updated for ' + plural(servings) + '.')
    }
  }

  return h('main', { class: 'page recipe-page' },
    h('div', { class: 'page-tools' },
      h('a', { class: 'back', href: '#/' }, icon('arrow-left', 18), ' Recipe box'),
      h('div', { class: 'tool-group' },
        h('button', { class: 'icon-button', title: 'Print recipe', 'aria-label': 'Print recipe', onclick: () => window.print() }, icon('printer', 19)),
        h('button', { class: 'button outline edit', onclick: () => editor(recipe) }, icon('pencil', 17), 'Edit recipe'),
      ),
    ),
    h('div', { class: 'recipe-lead' },
      h('div', { class: 'lead-photo' }, photo(recipe), favorite(recipe)),
      h('div', { class: 'lead-content' },
        h('div', { class: 'byline' }, source(recipe), recipe.link && icon('arrow-up-right', 14),
          !!recipe.author && h('span', null, 'by ', recipe.author)),
        h('h1', null, recipe.name),
        recipe.description && h('p', null, recipe.description),
        h('div', { class: 'metadata' },
          totalTime(recipe) > 0 && h('span', null, icon('clock-3'), duration(totalTime(recipe)), ' total'),
          h('span', null, icon('users-round'), plural(recipe.servings)),
        ),
        h('div', { class: 'timing' },
          recipe.prep > 0 && h('span', null, 'Prep ', duration(recipe.prep)),
          recipe.marinate > 0 && h('span', null, 'Marinate ', duration(recipe.marinate)),
          recipe.cook > 0 && h('span', null, 'Cook ', duration(recipe.cook)),
          recipe.rest > 0 && h('span', null, '+ ', duration(recipe.rest), ' rest'),
        ),
        h('button', { class: 'nutrition-box', onclick: () => nutritionPanel(recipe, servings), 'aria-label': 'Open nutrition and portion calculator' },
          h('span', { class: 'spread' }, h('b', null, 'Per serving'), h('span', null, 'Calculate portion ', icon('chevron-right', 15))),
          macros(recipe.nutrition),
        ),
        guide && h('a', { class: 'guide-link', href: recipeUrl(recipe) + '/guide' },
          icon('file-text', 21),
          h('span', null, guide.guideTitle, h('small', null, guide.method, ' · ', plural(guide.servings), ' · Printable PDF')),
          icon('chevron-right', 17),
        ),
      ),
    ),
    h('div', { class: 'cook-layout' },
      h('section', { class: 'ingredient-section' },
        h('div', { class: 'spread' },
          h('h2', null, 'Ingredients'),
          stepper({ label: 'servings to cook', value: servings, change: count => show({ servings: count, done: [] }) }),
        ),
        h('div', { class: 'spread info-line' }, h('span', null, 'For ', plural(servings)),
          servings !== recipe.servings && h('button', { class: 'text-button', onclick: () => show({ servings: recipe.servings, done: [] }) }, 'Reset to ', recipe.servings),
        ),
        h('ul', { class: 'ingredients' }, recipe.ingredients.map((raw, i) => {
          const { name, quantity, note } = scaleLine(raw, servings / recipe.servings)
          const id = 'ing' + i
          return h('li', null, h('label', { class: 'tick' },
            h('input', { type: 'checkbox', checked: done.includes(id), onchange: () => toggle(id) }),
            h('span', null, quantity && h('b', null, quantity, ' '), name, note && h('span', { class: 'extra' }, ', ', note)),
          ))
        })),
        h('button', { class: 'button primary add-list', onclick: addToList },
          icon(isListed ? 'check' : 'shopping-basket', 19),
          isListed ? 'View shopping list' : book.shopping[recipe.id] ? 'Update shopping list' : 'Add to shopping list',
        ),
      ),
      h('section', { class: 'method' },
        h('div', { class: 'spread' },
          h('h2', null, guide && recipe.source ? recipe.source + ' method' : 'Method'),
          !!done.length && h('button', { class: 'text-button', onclick: () => show({ done: [] }) }, 'Reset checks'),
        ),
        h('ol', null, recipe.steps.map((step, i) => {
          const id = 'step' + i
          const completed = done.includes(id)
          return h('li', null,
            h('button', { class: 'step-text', 'aria-pressed': completed, onclick: () => toggle(id) },
              h('span', { class: 'step-index' }, completed ? icon('check', 18) : i + 1),
              h('span', null, step),
            ))
        })),
        recipe.note && h('div', { class: 'note' }, h('h3', null, 'Kitchen notes'), h('p', null, recipe.note)),
      ),
    ),
    h('div', { class: 'recipe-footer' },
      recipe.link && h('a', { href: recipe.link, rel: 'noreferrer', target: '_blank' }, 'Original recipe ', icon('arrow-up-right', 15)),
      recipe.photoCredit && h('span', null, 'Photo by ', recipe.photoCredit),
    ),
  )
}

// ---------- Prep & cooking guide ----------

function guideStep(step, number) {
  let done = false
  const index = h('span', { class: 'step-index' }, number)
  const button = h('button', {
    class: 'step-text', 'aria-pressed': false,
    onclick: () => {
      done = !done
      button.setAttribute('aria-pressed', String(done))
      index.replaceChildren(done ? icon('check', 18) : String(number))
    },
  }, index, h('span', null, h('strong', null, step.label), ' ', step.text))
  return h('li', null, button)
}

function tickList(className, items) {
  return h('ul', { class: className }, items.map(item =>
    h('li', null, h('label', { class: 'tick' }, h('input', { type: 'checkbox' }), h('span', null, item)))))
}

function recipeGuide(recipe, guide) {
  return h('main', { class: 'page guide' },
    h('div', { class: 'page-tools' },
      h('a', { class: 'back', href: recipeUrl(recipe) }, icon('arrow-left', 18), 'Back to recipe'),
      h('a', { class: 'button primary', href: guide.pdf, download: recipe.id + '.pdf' }, icon('download', 17), 'Download PDF'),
    ),
    h('header', { class: 'guide-heading' },
      h('div', null,
        h('p', { class: 'byline' }, guide.guideTitle),
        h('h1', null, guide.title),
        h('div', { class: 'metadata' },
          h('span', null, icon('users-round'), plural(guide.servings)),
          h('span', null, icon('clock-3'), guide.time),
          h('span', null, icon('cooking-pot'), guide.method),
        ),
      ),
      photo(recipe),
    ),
    h('div', { class: 'cook-layout' },
      h('section', null,
        h('h2', null, 'Ingredients'),
        guide.ingredients.map(group => h('div', null,
          h('h3', { class: 'guide-group' }, group.heading),
          tickList('ingredients', group.items),
        )),
        h('aside', { class: 'note' }, h('h3', null, guide.tip.heading), h('p', null, guide.tip.text)),
      ),
      h('div', { class: 'method' },
        h('section', null, h('h2', null, 'Prep before cooking'), tickList('guide-prep', guide.prep)),
        h('section', null, h('h2', null, 'Cook in one pan'),
          h('ol', null, guide.steps.map((step, index) => guideStep(step, index + 1)))),
      ),
    ),
    h('footer', { class: 'recipe-footer' },
      h('div', { class: 'guide-sources' }, 'Sources', guide.sources.map(link =>
        h('a', { href: link.href, target: '_blank', rel: 'noreferrer' }, link.label, icon('arrow-up-right', 14)))),
      recipe.photoCredit && h('span', null, 'Photo by ', recipe.photoCredit),
    ),
  )
}

// ---------- Nutrition calculator ----------

function nutritionPanel(recipe, count) {
  let byWeight = false
  let portion = '1'
  let batchWeight = ''
  let plate = ''
  const live = h('div', { 'aria-live': 'polite' })
  const options = h('div', { class: 'portion-options' })

  function result() {
    const amount = byWeight ? count * Number(plate) / Number(batchWeight) : Number(portion)
    const validWeights = Number(batchWeight) > 0 && Number(plate) > 0 && Number(plate) <= Number(batchWeight)
    const valid = Number.isFinite(amount) && (byWeight ? validWeights : amount >= 0.01 && amount <= 999)
    const nutrition = valid ? scaledNutrition(recipe.nutrition, amount) : {}
    const values = nutrients.slice(4).filter(([key]) => nutrition[key] !== undefined)
    options.replaceChildren(...[[0.5, '½'], [1, '1'], [1.5, '1½'], [2, '2'], [count, 'Full batch']].map(([number, label]) =>
      h('button', {
        'aria-pressed': Number(portion) === number && (number !== count || label === 'Full batch'),
        onclick: () => { portion = String(number); self.redraw() },
      }, label)))
    if (!valid) {
      live.replaceChildren(h('p', { class: 'help prompt' },
        byWeight ? 'Enter positive weights. The portion cannot exceed the batch.' : 'Enter an amount from 0.01 to 999 servings.'))
      return
    }
    live.replaceChildren(...nodes([
      h('div', { class: 'nutrition-result' },
        h('p', null, byWeight ? Number(plate) + ' g · ' : 'For ',
          amount < 0.001 ? '<0.001 serving' : plural(Number(amount.toFixed(3))), ' ',
          Math.abs(amount - count) < 1e-9 ? '· full batch' : ''),
        macros(nutrition),
      ),
      !!values.length && h('dl', { class: 'nutrient-details' }, values.map(([key, label, unit]) =>
        h('div', null, h('dt', null, label), h('dd', null, formatNutrient(nutrition[key]), ' ', unit)))),
    ]))
  }

  const weight = (label, value, placeholder, change) => h('label', null, label,
    h('input', { type: 'number', inputmode: 'decimal', min: '0', step: 'any', value, placeholder,
      oninput: event => { change(event.currentTarget.value); result() } }))

  const self = openDialog({
    title: 'Nutrition', className: 'nutrition-dialog', showError: false,
    draw() {
      result()
      return [
        h('p', { class: 'subtitle' }, recipe.name),
        h('div', { class: 'segment' },
          h('button', { 'aria-pressed': !byWeight, onclick: () => { byWeight = false; self.redraw() } }, 'By serving'),
          h('button', { 'aria-pressed': byWeight, onclick: () => { byWeight = true; self.redraw() } }, 'By cooked weight'),
        ),
        byWeight ? [
          h('p', { class: 'help' }, 'Weigh the whole cooked batch of ', plural(count), ', then weigh your portion in grams. Exclude the plate and sides.'),
          h('div', { class: 'fields two' },
            weight('Cooked batch (g)', batchWeight, 'e.g. 800', value => { batchWeight = value }),
            weight('Your portion (g)', plate, 'e.g. 200', value => { plate = value }),
          ),
        ] : h('div', { class: 'portion-input' },
          h('label', null, 'Servings eaten', h('input', {
            type: 'number', min: '0.01', max: '999', step: 'any', inputmode: 'decimal', value: portion,
            oninput: event => { portion = event.currentTarget.value; result() },
          })),
          options,
        ),
        live,
        h('p', { class: 'help attribution' }, 'Estimates from ', source(recipe), ' for the chicken dish alone. One serving is ',
          recipe.servings === 1 ? 'the entire original recipe' : '1/' + recipe.servings + ' of the original recipe',
          '. Changes to ingredients and added sides aren’t included.'),
        h('a', { class: 'download-link', href: '/api/nutrition.csv', download: true }, icon('download', 16), ' Export all recipes per serving'),
      ]
    },
  })
}

// ---------- Shopping ----------

function planDialog(recipes, includeAll) {
  let choices = Object.fromEntries(recipes.map(recipe =>
    [recipe.id, state.book.shopping[recipe.id] ?? (includeAll ? recipe.servings : 0)]))
  const choose = next => { choices = next; self.redraw() }

  function planned() {
    const shopping = { ...state.book.shopping }
    for (const [id, count] of Object.entries(choices)) {
      if (count) shopping[id] = count
      else delete shopping[id]
    }
    return shopping
  }

  async function apply() {
    if (await save(updateList(state.book, planned()))) {
      self.close()
      location.hash = '#/shopping'
    }
  }

  const self = openDialog({
    title: 'Plan your shop',
    draw() {
      const rows = groceries({ ...state.book, shopping: planned() })
      const preset = single => choose(Object.fromEntries(recipes.map(recipe => [recipe.id, single ? 1 : recipe.servings])))
      return [
        h('p', { class: 'subtitle' }, 'Choose your recipes and how many servings to cook.'),
        h('div', { class: 'segment presets' },
          h('button', { 'aria-pressed': recipes.every(r => choices[r.id] === 1), onclick: () => preset(true) }, 'One serving each'),
          h('button', { 'aria-pressed': recipes.every(r => choices[r.id] === r.servings), onclick: () => preset(false) }, 'Full recipes'),
        ),
        recipes.map(recipe => h('div', { class: 'shopping-recipe choose' },
          h('label', { class: 'tick' },
            h('input', {
              type: 'checkbox', checked: !!choices[recipe.id], 'aria-label': 'Include ' + recipe.name,
              onchange: event => choose({ ...choices, [recipe.id]: event.currentTarget.checked ? recipe.servings : 0 }),
            }),
            photo(recipe),
            h('div', null, h('b', null, recipe.name), h('span', null, choices[recipe.id] ? plural(choices[recipe.id]) : 'Not on list')),
          ),
          choices[recipe.id] > 0 && stepper({
            label: recipe.name + ' servings', value: choices[recipe.id], change: n => choose({ ...choices, [recipe.id]: n }),
          }),
        )),
        h('div', { class: 'dialog-actions' },
          h('span', null, plural(rows.length, 'ingredient')),
          h('button', { class: 'button primary', disabled: !rows.length, onclick: () => void apply() }, icon('shopping-basket', 18), ' Save list'),
        ),
      ]
    },
  })
}

function confirmClear() {
  const self = openDialog({
    title: 'Clear shopping list?',
    draw: () => [
      h('p', null, 'Remove the ingredients and checked items from this list. Your recipes will stay saved.'),
      h('div', { class: 'dialog-actions' },
        h('button', { class: 'button outline', onclick: () => self.close() }, 'Cancel'),
        h('button', { class: 'button primary', onclick: async () => { if (await save(updateList(state.book, {}))) self.close() } }, 'Clear list'),
      ),
    ],
  })
}

function shoppingPage() {
  const book = state.book
  const selected = book.recipes.filter(recipe => book.shopping[recipe.id])
  const rows = groceries(book)
  const remaining = rows.filter(row => !book.checked.includes(row.id))
  const groups = aisles.map(name => ({ name, items: rows.filter(row => row.aisle === name) })).filter(group => group.items.length)

  async function copy() {
    const text = remaining.map(item => item.label + ' — ' + item.quantity + (item.optional ? ' (optional)' : '')).join('\n')
    try {
      await navigator.clipboard.writeText(text)
      notify('Copied ' + plural(remaining.length, 'item') + '.')
    } catch {
      openDialog({
        title: 'Copy your list', showError: false,
        draw: () => h('textarea', { readOnly: true, rows: 10, value: text, onfocus: event => event.currentTarget.select() }),
      })
    }
  }

  function change(id, count) {
    const shopping = { ...state.book.shopping }
    if (count) shopping[id] = count
    else delete shopping[id]
    void save(updateList(state.book, shopping))
  }

  function toggle(id) {
    const checked = state.book.checked.includes(id)
      ? state.book.checked.filter(x => x !== id)
      : [...state.book.checked, id]
    void save({ ...state.book, checked })
  }

  const choose = () => planDialog(state.book.recipes, false)
  return h('main', { class: 'page shopping-page' },
    h('div', { class: 'collection-tools' },
      h('h1', null, 'Shopping list'),
      !!rows.length && h('div', { class: 'tool-group' },
        h('button', { class: 'button outline', onclick: () => void copy(), disabled: !remaining.length }, icon('clipboard', 17), 'Copy unchecked'),
        h('button', { class: 'button outline', onclick: choose }, icon('plus', 18), ' Choose recipes'),
      ),
    ),
    !rows.length ? h('section', { class: 'empty' },
      h('img', { src: '/basket.svg', width: 146, height: 110, alt: '' }),
      h('h2', null, 'What are you cooking?'),
      h('p', null, 'Pick recipes and servings to combine their ingredients into one list.'),
      book.recipes.length
        ? h('button', { class: 'button primary', onclick: choose }, icon('shopping-basket', 18), 'Choose recipes')
        : h('button', { class: 'button primary', onclick: () => editor() }, icon('plus', 18), 'Add a recipe'),
    ) : h('div', { class: 'shopping-layout' },
      h('aside', { class: 'menu' },
        h('h2', null, 'On the menu'),
        selected.map(recipe => h('div', { class: 'shopping-recipe' },
          photo(recipe),
          h('div', null, h('a', { href: recipeUrl(recipe) }, recipe.name),
            stepper({
              value: book.shopping[recipe.id], label: recipe.name + ' servings', change: n => change(recipe.id, n),
              suffix: book.shopping[recipe.id] === 1 ? ' serving' : ' servings',
            }),
          ),
          h('button', { class: 'icon-button', 'aria-label': 'Remove ' + recipe.name + ' from shopping list', onclick: () => change(recipe.id, 0) }, icon('x', 17)),
        )),
        h('p', { class: 'help' }, 'Check off anything you already have. Adjusting servings updates the totals for you.'),
        h('button', { class: 'text-button', onclick: confirmClear }, icon('trash', 16), 'Clear list'),
      ),
      h('section', { class: 'shopping-items' },
        h('div', { class: 'spread progress' },
          h('span', null, !remaining.length && icon('check', 18), ' ', remaining.length ? remaining.length + ' of ' + rows.length + ' left' : 'All set'),
          book.checked.length > 0 && h('button', { class: 'text-button', onclick: () => void save({ ...state.book, checked: [] }) }, 'Uncheck all'),
        ),
        groups.map(group => h('section', null,
          h('h2', null, group.name),
          h('ul', null, group.items.map(row =>
            h('li', { class: 'shopping-item' },
              h('label', { class: 'tick' },
                h('input', { type: 'checkbox', checked: book.checked.includes(row.id), onchange: () => toggle(row.id) }),
                h('span', { class: 'item-desc' }, row.label, row.optional && h('small', null, 'Optional'), row.shared && h('small', null, 'Shared')),
                h('b', null, row.quantity),
              ),
            ))),
        )),
      ),
    ),
  )
}

// ---------- Add or edit a recipe ----------

const emptyRecipe = {
  name: '', source: '', link: '', author: '', image: '', description: '', photoCredit: '',
  id: '', servings: 2, prep: 0, cook: 0, rest: 0, marinate: 0, ingredients: [],
  steps: [], nutrition: {}, favorite: false, note: '',
}

async function readPhoto(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a JPG, PNG or WebP image.')
  }
  const bitmap = await createImageBitmap(file)
  const ratio = Math.min(1200 / bitmap.width, 1200 / bitmap.height, 1)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * ratio))
  canvas.height = Math.max(1, Math.round(bitmap.height * ratio))
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  for (const quality of [0.85, 0.72, 0.5]) {
    const data = canvas.toDataURL('image/jpeg', quality)
    if (data.length <= 600000) return data
  }
  throw new Error('Try a smaller image.')
}

function editor(initial) {
  const recipe = initial ?? emptyRecipe
  let image = recipe.image
  let busy = false
  let message = ''
  let deleting = false

  const photoEntry = h('div', { class: 'photo-entry' })
  const deleteArea = h('div', { style: 'display: contents' })
  const problem = h('p', { class: 'error', role: 'alert' })
  const submitButton = h('button', { class: 'button primary', type: 'submit' }, initial ? 'Save changes' : 'Save recipe')

  // Only these parts change while the form is open, so typed text is never redrawn.
  function refresh() {
    photoEntry.replaceChildren(...nodes([
      image && h('img', { src: image, alt: 'Current recipe' }),
      h('label', { class: 'button outline upload' }, icon('image-plus', 17), image ? 'Change photo' : 'Add photo',
        h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', disabled: busy, onchange: event => {
          const file = event.currentTarget.files?.[0]
          if (file) void upload(file)
        } })),
      image && h('button', { type: 'button', class: 'text-button', onclick: () => { image = ''; refresh() } }, 'Remove photo'),
    ]))
    deleteArea.replaceChildren(...nodes([
      initial && !deleting && h('button', { type: 'button', class: 'text-button danger', onclick: () => { deleting = true; refresh() } }, icon('trash', 16), 'Delete recipe'),
      initial && deleting && h('div', { class: 'delete-panel' },
        h('p', null, 'Delete this recipe and remove it from the shopping list?'),
        h('button', { type: 'button', class: 'button outline', onclick: () => { deleting = false; refresh() } }, 'Keep recipe'),
        h('button', { type: 'button', class: 'button danger', disabled: busy, onclick: () => void remove() }, 'Yes, delete'),
      ),
    ]))
    problem.textContent = message || state.error
    problem.hidden = !problem.textContent
    submitButton.disabled = busy
  }
  const set = changes => {
    if ('busy' in changes) busy = changes.busy
    if ('message' in changes) message = changes.message
    refresh()
  }

  async function upload(file) {
    set({ busy: true, message: '' })
    try {
      image = await readPhoto(file)
    } catch (err) {
      message = err instanceof Error ? err.message : 'Could not read this photo.'
    }
    set({ busy: false })
  }

  async function submit(form) {
    const data = new FormData(form)
    const text = key => String(data.get(key) ?? '').trim()
    const number = key => Number(text(key))
    const lines = key => text(key).split('\n').map(line => line.trim()).filter(Boolean)
    const nutrition = {}
    for (const [key] of nutrients) {
      if (text(key) !== '') nutrition[key] = number(key)
    }
    const next = {
      ...recipe, id: recipe.id || crypto.randomUUID(),
      name: text('name'), description: text('description'), link: text('link'),
      author: text('author'), source: text('source'), image,
      photoCredit: image === recipe.image ? recipe.photoCredit : '',
      servings: number('servings'), prep: number('prep'), cook: number('cook'),
      marinate: number('marinate'), rest: number('rest'),
      ingredients: lines('ingredients'), steps: lines('steps'), note: text('note'), nutrition,
    }
    if (!next.name || !next.ingredients.length || !next.steps.length) {
      return set({ message: 'Add a title, at least one ingredient and one cooking step.' })
    }
    if (next.link && !/^https?:\/\//i.test(next.link)) {
      return set({ message: 'Use a source link starting with https:// or http://.' })
    }
    set({ busy: true })
    const book = state.book
    const recipes = initial ? book.recipes.map(r => r.id === next.id ? next : r) : [next, ...book.recipes]
    const saved = await save(updateList({ ...book, recipes }, book.shopping))
    set({ busy: false })
    if (saved) {
      self.close()
      location.hash = recipeUrl(next)
      notify(initial ? 'Recipe updated' : 'Recipe saved')
    }
  }

  async function remove() {
    const book = state.book
    const recipes = book.recipes.filter(r => r.id !== recipe.id)
    const shopping = { ...book.shopping }
    delete shopping[recipe.id]
    set({ busy: true })
    if (await save(updateList({ ...book, recipes }, shopping))) {
      self.close()
      location.hash = '#/'
      notify('Recipe removed')
    } else set({ busy: false })
  }

  const minutes = (label, name) => h('label', null, label,
    h('input', { type: 'number', min: '0', max: '10080', name, value: recipe[name] }))
  const nutrientInputs = nutrients.map(([key, label, unit]) => h('label', null, label, ' (', unit, ')',
    h('input', { name: key, type: 'number', inputmode: 'decimal', min: '0', max: '10000000', step: 'any',
      placeholder: '—', value: recipe.nutrition[key] ?? '' })))

  const self = openDialog({
    className: 'editor-dialog', title: initial ? 'Edit recipe' : 'Add a recipe', showError: false,
    draw: () => h('form', { onsubmit: event => { event.preventDefault(); void submit(event.currentTarget) } },
      h('div', { class: 'fields' },
        h('label', null, 'Recipe name', h('input', { name: 'name', value: recipe.name, required: true, maxlength: 140, placeholder: 'Name your dish' })),
        photoEntry,
        h('label', null, 'Description', h('textarea', { rows: 2, name: 'description', maxlength: 1500, value: recipe.description })),
        h('div', { class: 'fields three' },
          h('label', null, 'Servings', h('input', { type: 'number', min: '1', max: '999', required: true, name: 'servings', value: recipe.servings })),
          minutes('Prep (min)', 'prep'),
          minutes('Cook (min)', 'cook'),
        ),
        h('div', { class: 'fields two' }, minutes('Marinate (min)', 'marinate'), minutes('Extra rest (min)', 'rest')),
        h('label', null, 'Ingredients ', h('span', { class: 'hint' }, 'One per line. Start with an amount to scale servings.'),
          h('textarea', { name: 'ingredients', rows: 5, required: true, value: recipe.ingredients.join('\n'), placeholder: '2 cups spinach\n1 tbsp olive oil' })),
        h('label', null, 'Method ', h('span', { class: 'hint' }, 'One step per line.'),
          h('textarea', { name: 'steps', rows: 5, required: true, value: recipe.steps.join('\n') })),
        h('label', null, 'Kitchen notes', h('textarea', { rows: 2, name: 'note', maxlength: 4000, value: recipe.note })),
        h('fieldset', null,
          h('legend', null, 'Nutrition per serving'),
          h('p', { class: 'help' }, 'Use estimates for one serving. Leave unknown values blank. Ingredient changes won’t recalculate these numbers.'),
          h('div', { class: 'fields two' }, nutrientInputs.slice(0, 4)),
          h('details', null, h('summary', null, 'More nutrients'), h('div', { class: 'fields two' }, nutrientInputs.slice(4))),
        ),
        h('div', { class: 'fields two' },
          h('label', null, 'Source', h('input', { name: 'source', maxlength: 140, value: recipe.source, placeholder: 'My kitchen' })),
          h('label', null, 'Author', h('input', { name: 'author', maxlength: 140, value: recipe.author })),
        ),
        h('label', null, 'Source link', h('input', { name: 'link', type: 'url', placeholder: 'https://', value: recipe.link })),
        deleteArea,
      ),
      h('div', { class: 'editor-bottom' },
        problem,
        h('div', { class: 'dialog-actions' },
          h('button', { type: 'button', class: 'button outline', onclick: () => self.close() }, 'Cancel'),
          submitButton,
        ),
      ),
    ),
  })
  self.listeners.push(refresh)
  refresh()
}

// ---------- Page frame ----------

function siteHeader(shopping) {
  const book = state.book
  const remaining = groceries(book).filter(row => !book.checked.includes(row.id)).length
  return h('header', { class: 'site-header' },
    h('div', { class: 'page site-bar' },
      h('a', { href: '#/', class: 'brand', 'aria-label': 'Supper home' }, h('img', { src: '/tomato.svg', alt: '' }), 'Supper'),
      h('nav', { 'aria-label': 'Main' },
        h('a', { href: '#/', 'aria-current': shopping ? undefined : 'page' }, icon('book-open', 18), ' Recipes'),
        h('a', { href: '#/shopping', 'aria-current': shopping ? 'page' : undefined },
          icon('shopping-basket', 19), ' Shopping list ', remaining > 0 && h('span', { class: 'list-count' }, remaining)),
      ),
      h('button', { class: 'button primary add-recipe', onclick: () => editor() }, icon('plus', 18), 'Add recipe'),
    ),
  )
}

function errorBanner() {
  if (!state.error) return h('div', { hidden: true })
  return h('div', { class: 'page error', role: 'alert' }, state.error, ' ',
    h('button', { class: 'text-button', onclick: () => location.reload() }, 'Reload'))
}

function render() {
  const book = state.book
  if (!book) {
    root.replaceChildren(h('main', { class: 'page status', role: 'status' }, state.error || 'Opening your recipe box…',
      state.error && h('button', { class: 'button outline', onclick: () => location.reload() }, 'Try again')))
    return
  }
  const route = state.route
  const shopping = route === '#/shopping'
  const recipe = book.recipes.find(r => route === recipeUrl(r) || route === recipeUrl(r) + '/guide')
  const guide = recipe && route.endsWith('/guide') ? guides.get(recipe.id) : undefined
  const title = guide ? guide.title + ' · ' + guide.guideTitle : recipe?.name
  document.title = (title || (shopping ? 'Shopping list' : 'Recipe box')) + ' · Supper'

  const parts = {
    header: siteHeader(shopping),
    error: errorBanner(),
    main: shopping ? shoppingPage() : recipe && guide ? recipeGuide(recipe, guide) : recipe ? recipePage(recipe) : recipeBox(),
  }
  if (!shell) {
    shell = { ...parts, toast: h('div', { class: 'toast', role: 'status' }) }
    root.replaceChildren(shell.header, shell.error, shell.main, shell.toast)
    return
  }
  keepFocus(() => root, () => {
    for (const [name, node] of Object.entries(parts)) {
      shell[name].replaceWith(node)
      shell[name] = node
    }
  })
}

render()
void load()
