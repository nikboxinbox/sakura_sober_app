// Генерирует PNG-иконки PWA из SVG (пастельное дерево).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Resvg } from '@resvg/resvg-js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function render(source, size, dest) {
  const svg = readFileSync(resolve(root, 'public', source), 'utf8')
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: size },
    background: 'rgba(0,0,0,0)',
  })
  const png = resvg.render().asPng()
  writeFileSync(resolve(root, 'public', dest), png)
  console.log(`  ✓ ${dest} (${size}px)`)
}

console.log('Генерация PWA-иконок…')
mkdirSync(resolve(root, 'public', 'icons'), { recursive: true })

render('icon.svg', 192, 'icons/icon-192.png')
render('icon.svg', 512, 'icons/icon-512.png')
render('icon-maskable.svg', 512, 'icons/icon-maskable-512.png')
render('icon.svg', 180, 'apple-touch-icon.png')
render('icon.svg', 32, 'favicon-32.png')

console.log('Готово.')
