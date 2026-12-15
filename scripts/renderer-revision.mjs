import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'

const root = new URL('../', import.meta.url)
const inputs = [
  'apps/renderer/Dockerfile',
  'apps/renderer/uv.lock',
  'apps/renderer/renderer/render.py',
  'packages/contracts/render-v1.json',
]
const hash = createHash('sha256')
for (const name of inputs) {
  hash.update(name + '\0' + (await readFile(new URL(name, root), 'utf8')).replaceAll('\r\n', '\n') + '\0')
}
const destination = new URL('apps/web/src/renderer-revision.json', root)
const value = JSON.stringify({ revision: hash.digest('hex') }, null, 2) + '\n'
if (process.argv.includes('--check')) {
  const current = (await readFile(destination, 'utf8')).replaceAll('\r\n', '\n')
  if (value !== current) throw new Error('Run node scripts/renderer-revision.mjs after modifying renderer dependencies or settings')
} else {
  await writeFile(destination, value)
}
