import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { recipeServer } from './http.ts'

const port = Number(process.env.PORT ?? 4177)
const folder = resolve(process.env.RECIPE_DATA_DIR || '.data')
mkdirSync(folder, { recursive: true, mode: 0o700 })
const server = recipeServer(join(folder, 'recipes.sqlite'), resolve('dist'))
server.listen(port, '127.0.0.1', () => {
  console.log('Supper is open at http://127.0.0.1:' + port)
})
server.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code === 'EADDRINUSE') {
    console.error('Port ' + port + ' is in use. If Supper is running, open http://127.0.0.1:' + port)
  } else {
    console.error(error)
  }
  process.exit(1)
})
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => server.close())
}
