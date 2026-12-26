import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const siteRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outputRoot = resolve(siteRoot, 'dist')
const routes = ['', 'about', 'terms', 'privacy', 'accessibility', 'contact']

for (const route of routes) {
  const html = await readFile(resolve(outputRoot, route, 'index.html'), 'utf8')
  if (/\b(?:draft|fictional|sample)\b|Encore Ipsum Studio|encore\.example/i.test(html)) {
    throw new Error(`Publication blocked: replace the sample legal details on /${route}/`)
  }
  if (html.includes('app.hitsbyencore.com')) {
    throw new Error(`Publication blocked: the marketing page /${route}/ links to the app`)
  }
}
