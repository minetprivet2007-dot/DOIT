// Сборка без зависимостей. Команда из корня проекта — node src/build.cjs
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
process.chdir(path.join(__dirname, '..'))
const read = (p) =>
  fs
    .readFileSync(p, 'utf8')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .trim()
const source = (name) => read('src/' + name)
const icon = source('icon.svg')
let html = source('template.html')
function insert(token, data) {
  if (html.split(token).length !== 2) throw Error('Проверь метку в шаблоне ' + token)
  html = html.replace(token, () => data)
}
for (const name of ['tools.html', 'settings.html']) insert('<!-- {{' + name + '}} -->', source(name))
for (const name of ['config.js', 'base.css', 'ui.css']) insert('/* {{' + name + '}} */', source(name))
insert('{{icon}}', 'data:image/svg+xml,' + encodeURIComponent(icon))
const shared = read('supabase/functions/doit-core/schema.mjs').replace(/^export /gm, '')
const modules = [
  '"use strict";',
  source('base.js'),
  shared,
  ...['personal', 'voice', 'business', 'docs', 'app'].map((n) => source(n + '.js')),
]
const js = modules.join('\n;\n')
new vm.Script(js, { filename: 'app.js' })
new vm.Script(source('config.js'), { filename: 'config.js' })
if (/<\/script/i.test(js + source('config.js'))) throw Error('Проверь закрывающий тег script')
insert('/* {{app}} */', js)
if (process.argv.includes('--manifest'))
  html = html.replace('</head>', '<link rel="manifest" href="./manifest.webmanifest">\n</head>')
const out = 'site'
fs.mkdirSync(out, { recursive: true })
fs.writeFileSync(out + '/icon.svg', icon)
fs.writeFileSync(
  out + '/manifest.webmanifest',
  JSON.stringify(
    {
      name: 'DOIT',
      short_name: 'DOIT',
      lang: 'ru',
      start_url: './',
      display: 'standalone',
      theme_color: '#080d0a',
      background_color: '#080d0a',
      icons: [{ src: 'icon.svg', type: 'image/svg+xml', sizes: 'any' }],
    },
    null,
    2,
  ),
)
fs.writeFileSync(out + '/index.html', html + '\n')
console.log('Готово', fs.statSync(out + '/index.html').size, 'байт')
