import { useState } from 'preact/hooks'
import { Beef, Download, Droplet, Flame, Wheat } from 'lucide-preact'
import { formatNutrient, nutrients, scaledNutrition, type Nutrition, type Recipe } from './model.ts'
import { Dialog, plural, Source } from './ui.tsx'

const summary = [
  { key: 'calories', icon: Flame, label: 'Calories', unit: '' },
  { key: 'protein', icon: Beef, label: 'Protein', unit: 'g' },
  { key: 'carbs', icon: Wheat, label: 'Carbs', unit: 'g' },
  { key: 'fat', icon: Droplet, label: 'Fat', unit: 'g' },
] as const

export function Macros({ nutrition }: { nutrition: Nutrition }) {
  if (!Object.keys(nutrition).length) return <span class="missing">No nutrition information yet</span>
  return <span class="macros">
    {summary.map(({ key, icon: Icon, label, unit }) => <span key={key} class={'metric ' + key}>
      <span class="number"><Icon size={18}/>{formatNutrient(nutrition[key])}{nutrition[key] !== undefined && unit}</span>
      <span class="nutrient-label">{label}</span>
    </span>)}
  </span>
}

export function NutritionPanel({ recipe, count, close }: { recipe: Recipe, count: number, close: () => void }) {
  const [byWeight, setByWeight] = useState(false)
  const [portion, setPortion] = useState('1')
  const [batch, setBatch] = useState('')
  const [plate, setPlate] = useState('')
  const amount = byWeight ? count * Number(plate) / Number(batch) : Number(portion)
  const validWeights = Number(batch) > 0 && Number(plate) > 0 && Number(plate) <= Number(batch)
  const valid = Number.isFinite(amount) && (byWeight ? validWeights : amount >= 0.01 && amount <= 999)
  const nutrition = valid ? scaledNutrition(recipe.nutrition, amount) : {}
  const values = nutrients.slice(4).filter(([key]) => nutrition[key] !== undefined)
  return <Dialog title="Nutrition" close={close} className="nutrition-dialog">
    <p class="subtitle">{recipe.name}</p>
    <div class="segment">
      <button aria-pressed={!byWeight} onClick={() => setByWeight(false)}>By serving</button>
      <button aria-pressed={byWeight} onClick={() => setByWeight(true)}>By cooked weight</button>
    </div>
    {byWeight ? <>
      <p class="help">Weigh the whole cooked batch of {plural(count)}, then weigh your portion in grams. Exclude the plate and sides.</p>
      <div class="fields two">
        <label>Cooked batch (g)<input type="number" inputMode="decimal" min="0" step="any" value={batch} placeholder="e.g. 800" onInput={e => setBatch(e.currentTarget.value)}/></label>
        <label>Your portion (g)<input type="number" inputMode="decimal" min="0" step="any" value={plate} placeholder="e.g. 200" onInput={e => setPlate(e.currentTarget.value)}/></label>
      </div>
    </> : <div class="portion-input">
      <label>Servings eaten<input type="number" min="0.01" max="999" step="any" inputMode="decimal" value={portion} onInput={e => setPortion(e.currentTarget.value)}/></label>
      <div class="portion-options">
        {[[0.5, '½'], [1, '1'], [1.5, '1½'], [2, '2'], [count, 'Full batch']].map(([number, label]) =>
          <button aria-pressed={Number(portion) === number && (number !== count || label === 'Full batch')} key={label} onClick={() => setPortion(String(number))}>{label}</button>)}
      </div>
    </div>}
    <div aria-live="polite">
      {!valid ? <p class="help prompt">{byWeight ? 'Enter positive weights. The portion cannot exceed the batch.' : 'Enter an amount from 0.01 to 999 servings.'}</p>
        : <>
          <div class="nutrition-result">
            <p>{byWeight ? Number(plate) + ' g · ' : 'For '}{amount < 0.001 ? '<0.001 serving' : plural(Number(amount.toFixed(3)))} {Math.abs(amount-count) < 1e-9 ? '· full batch' : ''}</p>
            <Macros nutrition={nutrition}/>
          </div>
          {!!values.length && <dl class="nutrient-details">{values.map(([key, label, unit]) =>
            <div key={key}><dt>{label}</dt><dd>{formatNutrient(nutrition[key])} {unit}</dd></div>
          )}</dl>}
        </>}
    </div>
    <p class="help attribution">Estimates from <Source recipe={recipe}/> for the chicken dish alone. One serving is {recipe.servings === 1 ? 'the entire original recipe' : '1/' + recipe.servings + ' of the original recipe'}. Changes to ingredients and added sides aren’t included.</p>
    <a class="download-link" href="/api/nutrition.csv" download><Download size={16}/> Export all recipes per serving</a>
  </Dialog>
}
