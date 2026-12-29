import { useState } from 'preact/hooks'
import { ArrowLeft, ArrowUpRight, Check, Clock3, Download, Thermometer, UsersRound } from 'lucide-preact'
import type { Recipe } from './model.ts'
import { Photo, plural, recipeUrl } from './ui.tsx'
import tuscan from './guides/creamy-tuscan-chicken.json'
import tuscanPdf from '../output/pdf/creamy-tuscan-chicken.pdf?url'

type Guide = typeof tuscan & { pdf: string }

// A guide is a fixed batch, independent of the adjustable shopping quantities.
export const guides = new Map<string, Guide>([
  ['creamy-tuscan-chicken', { ...tuscan, pdf: tuscanPdf }],
])

function Step({ number, text }: { number: number, text: string }) {
  const [done, setDone] = useState(false)
  return <li>
    <button class="step-text" aria-pressed={done} onClick={() => setDone(!done)}>
      <span class="step-index">{done ? <Check size={18}/> : number}</span>
      <span>{text}</span>
    </button>
  </li>
}

export function RecipeGuide({ recipe, guide }: { recipe: Recipe, guide: Guide }) {
  let number = 0
  return <main class="page guide">
    <div class="page-tools">
      <a class="back" href={recipeUrl(recipe)}><ArrowLeft size={18}/>Back to recipe</a>
      <a class="button primary" href={guide.pdf} download={recipe.id + '.pdf'}><Download size={17}/>Download PDF</a>
    </div>
    <header class="guide-heading">
      <div>
        <p class="byline">Prep &amp; baking guide</p>
        <h1>{guide.title}</h1>
        <div class="metadata">
          <span><UsersRound/>{plural(guide.servings)}</span>
          <span><Clock3/>{guide.time}</span>
          <span><Thermometer/>Oven at {guide.oven}</span>
        </div>
      </div>
      <Photo recipe={recipe}/>
    </header>
    <div class="cook-layout">
      <section>
        <h2>Ingredients</h2>
        {guide.ingredients.map(group => <div key={group.heading}>
          <h3 class="guide-group">{group.heading}</h3>
          <ul class="ingredients">
            {group.items.map(item => <li key={item}>
              <label class="tick"><input type="checkbox"/><span>{item}</span></label>
            </li>)}
          </ul>
        </div>)}
        <p class="guide-tip">{guide.shaker}</p>
      </section>
      <div class="method">
        {guide.sections.map(group => <section key={group.heading}>
          <h2>{group.heading}</h2>
          <ol start={number + 1}>
            {group.steps.map(text => <Step key={text} number={++number} text={text}/>)}
          </ol>
        </section>)}
        <aside class="note">
          <h3>Skillet option</h3>
          <p>{guide.skillet}</p>
        </aside>
      </div>
    </div>
    <footer class="recipe-footer">
      <div class="guide-sources">Oven adaptation based on
        {guide.sources.map(source => <a key={source.href} href={source.href} target="_blank" rel="noreferrer">
          {source.label}<ArrowUpRight size={14}/>
        </a>)}
      </div>
      {recipe.photoCredit && <span>Photo by {recipe.photoCredit}</span>}
    </footer>
  </main>
}
