# Supper

A personal recipe box for this computer. Open [Supper](http://127.0.0.1:4177/) once the local app is running.

## Run it

You need [Blood](https://github.com/anomalyco/blood) 0.0.25 with `blood` on your PATH. In the Recipes project, run `./run`. It compiles the server to `bin/supper` and starts it. To start an existing build without recompiling, run `bin/supper`. If the app is already running, just open the link above.

The app is plain HTML, CSS and JavaScript in [web/](web/), served as-is with no build step and no packages. The server is written in Blood (`server/*.blood`) and listens on the loopback interface only. It stores recipes, photos you add, favorites, shopping quantities and shopping checkmarks in `.data/recipes.sqlite`. The database persists across server restarts and is ignored by Git. Stop the server before making a file backup. The two recipes in [server/starters.json](server/starters.json) are inserted only when the book is first created.

A different port or data folder can be selected with `PORT` and `RECIPE_DATA_DIR`; a new data folder is created readable by you only. `bin/supper` finds the app files from its own location, so it can be started from any folder; set `RECIPE_APP_DIR` if you move the binary elsewhere. A failed read or save is explained on the server's stderr. There is no account, remote sync or automatic startup after a reboot.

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

The icons are from [Lucide](https://lucide.dev) (ISC License). The typefaces are DM Sans and Newsreader (SIL Open Font License).

The dish photos are local copies for this private recipe book. Keep their credits with them and replace or license the photos before any public release.

## Verify changes

```sh
blood test
blood check
blood lint
```

`blood test` runs the unit tests for book validation, SQLite persistence and nutrition CSV export. The pages in `web/` have no automated tests; open the app and try the change.
