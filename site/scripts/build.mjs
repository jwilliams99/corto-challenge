import { copyFile, mkdir, rm } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const siteRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const repositoryRoot = resolve(siteRoot, '..')
const outputRoot = resolve(siteRoot, 'dist')

const files = [
  ['site/src/index.html', 'index.html'],
  ['site/src/styles.css', 'styles.css'],
  ['brand/variants/colour/encore-horizontal-on-light.svg', 'assets/encore-logo.svg'],
  ['brand/web/favicon.svg', 'favicon.svg'],
]

await rm(outputRoot, { recursive: true, force: true })

for (const [source, destination] of files) {
  const outputFile = resolve(outputRoot, destination)
  await mkdir(dirname(outputFile), { recursive: true })
  await copyFile(resolve(repositoryRoot, source), outputFile)
}
