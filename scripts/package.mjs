import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const { name, version } = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8'))
const destination = join(root, 'release', `${name}-${version}`)

function copy(path) {
  const file = join(destination, path)
  mkdirSync(dirname(file), { recursive: true })
  copyFileSync(join(root, path), file)
}

for (const path of ['app.json', 'README.md', 'backend/routes.py', 'src/server/boardStore.ts', 'src/server/worker.ts', 'ui/dist/index.mjs']) {
  copy(path)
}

for (const name of readdirSync(join(root, 'src/domain'))) {
  if (name.endsWith('.ts') && !name.endsWith('.test.ts')) copy(join('src/domain', name))
}

if (existsSync(join(root, 'LICENSE'))) copy('LICENSE')
writeFileSync(join(destination, 'package.json'), JSON.stringify({ name, version, type: 'module', private: true }, null, 2) + '\n')
console.log(`Install this folder in Kiro Crew: ${destination}`)
