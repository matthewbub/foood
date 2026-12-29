# Supper

A personal recipe box for this computer. Open [Supper](http://127.0.0.1:4177/) once the local app is running.

## Run it

Use Node 22.13 or newer. In the Recipes project, run `npm ci` on a fresh checkout, then `npm start`. In T3, the **Open recipes** script runs the same start command. If the app is already running, just open the link above.

The app is built with Preact, TypeScript and Vite. A Node server listens on the loopback interface. It stores recipes, photos you add, favorites, shopping quantities and shopping checkmarks in `.data/recipes.sqlite`. The database persists across server restarts and is ignored by Git. Stop the server before making a file backup. The two recipes in [server/starters.ts](server/starters.ts) are inserted only when the book is first created.

A different port or data folder can be selected with `PORT` and `RECIPE_DATA_DIR`. There is no account, remote sync or automatic startup after a reboot.

## Cook and shop

- Open [Creamy Tuscan Chicken’s prep and cooking guide](http://127.0.0.1:4177/#/recipe/creamy-tuscan-chicken/guide) for the four-serving skillet recipe, prep checklist and five cooking steps. The one-page PDF follows the same steps. The original Delish method is separate, and changing shopping quantities leaves the guide unchanged.
- Open a recipe and change **Ingredients** to make a smaller batch. The per-serving nutrition stays constant. Checks beside ingredients and steps are temporary cooking aids.
- Choose **Shop both recipes → One serving each** to try both dishes. Adjust either serving count before saving. Matching ingredients are combined. Changing a quantity reopens the corresponding shopping item.
- When adding recipes, put one ingredient per line. A leading amount such as `1 1/2 cups`, `½ tsp` or `2 lb` scales with the batch. Put preparation notes after a comma. Unmeasured lines and unrecognized ranges stay as written. Check free-form ingredient text when scaling.
- Tap the nutrient row to calculate a portion. Enter servings eaten, or weigh the entire cooked batch and your plate of food in grams, excluding dishes and sides. The latter uses the portion weight divided by the batch weight, multiplied by the number of servings cooked. It assumes the ingredients are distributed evenly.
- [Download the nutrition CSV](http://127.0.0.1:4177/api/nutrition.csv) for one row per recipe with one serving’s values. An empty nutrient is unreported. A zero is an explicit value. [The local JSON endpoint](http://127.0.0.1:4177/api/book) includes the recipes, their per-serving nutrition and shopping state.

## Sources

Both recipes use condensed cooking directions and the publishers’ original per-serving nutrition estimates. Added sides and recipe substitutions are excluded. Editing ingredients or changing the yield in the editor does not estimate new nutritional values. Update the per-serving fields if the recipe changes.

- [Creamy Tuscan Chicken](https://www.delish.com/cooking/recipe-ideas/a19636089/creamy-tuscan-chicken-recipe/) by Lena Abraham for Delish. Four servings and 45 minutes, including 10 minutes of prep. The cook time uses the remaining 35 minutes. Photo by Bryan Gardner for Delish.
- [Lemon Garlic Chicken](https://www.themediterraneandish.com/lemon-garlic-chicken/) by Suzy Karadsheh for The Mediterranean Dish. Six servings and 48 minutes, including the 30-minute minimum marinade. Allow another 5 minutes for resting. Photo by Andrea Gralow for The Mediterranean Dish.

The dish photos are local copies for this private recipe book. Keep their credits with them and replace or license the photos before any public release.

## Verify changes

```sh
npm run check
npm test
npm run test:ui
```

The UI suite uses a fresh in-memory SQLite database for every test. It uses installed Chrome by default. Set `CHROME_CHANNEL=chromium` to use Playwright Chromium if available. The database and serving calculations are also tested separately without a browser.
