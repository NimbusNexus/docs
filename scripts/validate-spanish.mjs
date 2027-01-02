#!/usr/bin/env node
/**
 * The Spanish pages and titles are neutral Latin American Spanish and say "tú"
 * to the reader (DEV-3522). This check fails on words and forms from Spain, with
 * the file, the line and what to write instead.
 *
 * It reads every `content/**\/es.md` and every Spanish text of `manifest.json`.
 * It doesn't read code: fenced blocks, inline code, link targets, heading ids
 * and `{{placeholders}}` are left out.
 *
 *   node scripts/validate-spanish.mjs              all pages and the manifest
 *   node scripts/validate-spanish.mjs FILE ...     only these files
 *
 * A word belongs here only when it is wrong in every sentence the docs could
 * need, so a word with a second, neutral meaning is matched together with its
 * neighbours.
 */
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

/** `\b` knows only ASCII letters: it sees a word end inside "añadir". */
const word = (body, flags = 'giu') =>
  new RegExp(`(?<!\\p{L})(?:${body})(?!\\p{L})`, flags)

/** A word that is wrong only as a noun: it has to follow one of these. */
const NOUN =
  '(?:el|la|los|las|un|una|unos|unas|del|al|de|en|con|por|y|este|esta|estos|estas|ese|esa|su|sus|tu|tus|cada)'

const SPAIN = [
  [word('añad\\p{L}*'), 'agregar'],
  [word('costes?'), 'costo'],
  [
    word(
      '(?:el|los|un|unos|del|al|este|estos|ese|su|sus|tu|tus|cada|mismo) importes?|importes? (?:total|mínimo|máximo|fijo)',
    ),
    'monto',
  ],
  [word('introdu(?!cción|cciones)[cz]\\p{L}*'), 'ingresar, escribir'],
  [word('teclea\\p{L}*'), 'escribir'],
  [word('ajustes'), 'configuración, opciones'],
  [word('por defecto'), 'predeterminado, de forma predeterminada'],
  [word('puls(?:a|as|ar|e|es|en|an|ando|ado)(?:l[aeo]s?)?'), 'hacer clic en, presionar'],
  [word('pinch(?:a|ar|e|en|ando)'), 'hacer clic en'],
  [word('caduc\\p{L}*'), 'expirar; vencer (a card, a credit)'],
  [word('compr(?:ob|ueb)\\p{L}*'), 'revisar, verificar, consultar'],
  [
    word('gestion(?:a|e|o|an|en|as|es|ar|ado|ada|ados|adas|ando|amos|ará|arán|able)\\p{L}*'),
    'administrar',
  ],
  [word('sustitu(?!ción|ciones)\\p{L}*'), 'reemplazar'],
  [word('rellen\\p{L}*'), 'completar'],
  [word('cortafuegos'), 'firewall'],
  [word('cabeceras?'), 'encabezado'],
  [word(`${NOUN} instantáneas?`), 'snapshot'],
  [word('incidencias?'), 'problema, incidente'],
  [word('recuentos?'), 'conteo'],
  [word('(?:pide|pedir|solicita|solicitar) (?:un |tu )?presupuestos?'), 'cotización'],
  [word('extractos?'), 'estado de cuenta'],
  [word('ficheros?'), 'archivo'],
  [word('ordenador(?:es)?'), 'computadora'],
  [word('(?:el|un|su|tu|mi|del|al|los|unos|tus) portátil(?:es)?'), 'laptop'],
  [word('(?:el|un|su|tu|mi|del|al|tus) móvil(?:es)?'), 'teléfono'],
  [word('ratón'), 'mouse'],
  [word('vídeos?'), 'video'],
  [word('borr(?!ador|oso)\\p{L}*'), 'eliminar; limpiar (a field)'],
  [word('co(?:g|j)(?:e|er|es|ed|ido|a|as|emos)'), 'tomar, elegir'],
  [word('monitorizaci[óo]n|monitoriza\\p{L}*'), 'monitoreo, monitorear'],
  [
    word('autoescalado|(?:el|un|del|al|de|y|su) escalado|escalado (?:automático|horizontal|vertical|manual)'),
    'escalamiento',
  ],
  [word('(?:el|un|del|al) redimensionado|redimensionamiento'), 'cambio de tamaño'],
  [word('(?:el|un|del|de) enrutado'), 'enrutamiento'],
  [word('antelación'), 'anticipación'],
  [word('salvo que'), 'a menos que'],
  [word('en vez de'), 'en lugar de'],
  [word('tras'), 'después de (after), detrás de (behind)'],
  [word('al momento(?! de)'), 'de inmediato'],
  [word('bajo petición'), 'a solicitud'],
  [word('contact(?:a|as|ar|e|es|en|ando) con'), 'contactar a'],
  [word('merece la pena'), 'vale la pena'],
  [word('acab(?:a|as|an|ar|e|en) en'), 'terminar en'],
  [word('previst[oa]s?'), 'planeado, programado'],
  [word('provision(?!al)\\p{L}*'), 'aprovisionar (Spanish), or the English word in code'],
  [word('librerías?'), 'biblioteca'],
  [word('(?:dominio|modo)s? de fallos?'), 'dominio de falla, modo de falla'],
  [word('(?:el|un|del|al|cada|algún|ningún|este|ese|primer|tercer) fallos?|los fallos|unos fallos'), 'la falla'],
  [word('downtime'), 'tiempo de inactividad'],
  [word('analíticas'), 'analítica'],
  [word('(?:la|una|las|unas) escuchas?'), 'listener'],
  [word('ámbitos?'), 'alcance'],
  [word('clusters?(?! mode)'), 'clúster'],
  [word('de dos factores|2FA'), 'verificación en dos pasos'],
  [word('recogida de'), 'recolección de'],
  [word('aparca(?:r|do|da|dos|das)'), 'en espera, pausado'],
  [word('RGPD'), 'GDPR'],
  [word('el mail'), 'el correo, el email'],
  [word('Fráncfort'), 'Frankfurt'],
  [word('(?:en su|en el mismo) sitio(?! web)'), 'en su lugar, en el mismo lugar'],
  [word('routers?'), 'enrutador'],
  [word('iconos?'), 'ícono'],
  [word('almacenamiento en bloque'), 'almacenamiento en bloques'],
  [word('guay|mola|molan|chul[oa]s?|currar?|flipar?'), 'a neutral word'],
  [
    word('(?:la|una|las|unas|esta|estas|esa|esas|otra|nueva|misma) (?:pipelines?|payloads?|releases?)'),
    'masculine: el pipeline, el payload, un release',
  ],
  [
    /(?<!\p{L})(?:[Ee]l|[Uu]n|[Ee]ste|[Oo]tro|[Dd]el|[Aa]l|[Tt]u propio) Mac(?!\p{L})/gu,
    'la Mac, una Mac',
  ],
  [/[«»]/gu, '“ ”'],
]

/** "No se ha podido cargar" → "No se pudo cargar". "Es posible que se haya
 *  cerrado" is another form and is fine. */
const COMPOUND_PAST = [
  [
    word('(?:he|has|ha|hemos|habéis|han) \\p{L}+(?:[aií]do|to|cho|so)'),
    'the simple past',
  ],
]

/* "Pídele que agregue el proyecto" has the same verb as the command "Agregue el
 * proyecto", so these count only as the first word of a sentence. */
const USTED_COMMANDS =
  'abra|actualice|administre|agregue|asigne|busque|cambie|cierre|complete|conecte|' +
  'configure|confirme|consulte|contacte|cree|defina|deje|descargue|desactive|' +
  'edite|elija|elimine|envíe|escriba|espere|evite|explore|guarde|habilite|haga|' +
  'indique|ingrese|inicie|intente|invite|mantenga|navegue|pegue|permita|pida|' +
  'ponga|presione|pruebe|quite|recargue|reserve|revise|seleccione|solicite|suba|' +
  'utilice|verifique|vuelva'

const USTED = [
  [word('usted'), 'tú'],
  [
    new RegExp(
      `(?:^|[.:;!?—·] |[¡¿(] ?|\\| )(?:${USTED_COMMANDS})(?:l[aeo]s?|se)?(?!\\p{L})`,
      'giu',
    ),
    'the tú command',
  ],
]

const VOSOTROS = [
  [word('vosotr[ao]s|vuestr[ao]s?'), 'ustedes, su'],
  [word('os', 'gu'), 'te, les'],
  [word('(?!dieciséis|veintiséis)\\p{L}+[áé]is'), 'the tú form'],
]

const VOS = [[word('vos|sos|tenés|podés|querés|sabés|hacé|elegí'), 'the tú form']]

/** 1,000 and 1.6, $5,000, 20%. IPv4 addresses are taken out before. */
const FIGURES = [
  [/(?<![\d.\p{L}])[1-9]\d{0,2}(?:\.\d{3})+(?![\d.])/gu, 'a comma between thousands: 1,000'],
  [/(?<![\d.,\p{L}])[1-9]\d{0,2}(?:[ \u00a0\u202f]000)+(?![\d.,])/gu, 'a comma between thousands: 1,000'],
  [/(?<![\d,])\d+,\d{1,2}(?![\d,])/gu, 'a decimal point: 1.6'],
  [/\d %/gu, 'no space: 20%'],
  [/\d ?\$(?![\p{L}_{(])/gu, 'the sign in front: $5'],
]

const RULES = [...SPAIN, ...COMPOUND_PAST, ...USTED, ...VOSOTROS, ...VOS, ...FIGURES]

/** Keeps the line breaks of what it removes, so that line numbers stay right. */
const blank = (text) => text.replace(/[^\n]+/g, ' ')

/** The prose of a Markdown page, line for line; code and addresses are blank. */
function prose(raw) {
  const lines = raw.split('\n')
  let fence = null
  let frontmatter = lines[0] === '---'

  const kept = lines.map((line, index) => {
    if (frontmatter) {
      if (index === 0) return ''
      if (line === '---') {
        frontmatter = false
        return ''
      }
      // The pages write `openapiTag`, the schema `openApiTag`: either is a name, not prose.
      if (/^(publishedAt|updatedAt|kind|openapiTag|openapiSpec):/i.test(line)) return ''
      return line.replace(/^\s*(-\s*)?[A-Za-z]+:\s*/, '').replace(/^"|"$/g, '')
    }
    const marker = /^\s*(?:>\s*)*(`{3,}|~{3,})/.exec(line)
    if (fence) {
      const closes =
        marker &&
        marker[1][0] === fence[0] &&
        marker[1].length >= fence.length &&
        line.trim().replace(/^(?:>\s*)*/, '') === marker[1]
      if (closes) fence = null
      return ''
    }
    if (marker) {
      fence = marker[1]
      return ''
    }
    return line
  })

  return kept
    .join('\n')
    .replace(/<!--[\s\S]*?-->/g, blank)
    .replace(/(`+)(?:(?!\n[ \t]*\n)[\s\S])*?[^`]\1(?!`)/g, blank)
    .replace(/\]\((?:[^()\n]|\([^()\n]*\))*\)/g, ']')
    .replace(/^\s*\[[^\]\n]+\]:.*$/gm, '')
    .replace(/<?https?:\/\/[^\s)>\]]+>?/g, ' ')
    .replace(/<\/?[a-z][^>\n]*>/gi, ' ')
    .replace(/\{#[^}\n]*\}/g, '')
    .replace(/\{\{[^}\n]*\}\}/g, '0')
    .replace(/\*+/g, '')
}

/** Joins the wrapped lines of a paragraph, so that "por\ndefecto" is seen. A
 *  blank line, a heading, a list item and a table row each start a new one. */
function blocks(text) {
  const out = []
  let block = null
  text.split('\n').forEach((line, index) => {
    const bare = line.replace(/^\s*(?:>\s*)*/, '')
    const starts = /^(#{1,6}\s|[-+]\s|\d+\.\s|\|)/.test(bare)
    if (!bare.trim()) {
      block = null
      return
    }
    const content = bare.replace(/^(#{1,6}\s+|[-+]\s+|\d+\.\s+)/, '').trim()
    if (!block || starts) {
      block = { text: content, lines: [[0, index + 1]] }
      out.push(block)
    } else {
      block.text += ' '
      block.lines.push([block.text.length, index + 1])
      block.text += content
    }
    if (/^(#{1,6}\s|\|)/.test(bare)) block = null
  })
  return out
}

const IPV4 = /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?:\/\d{1,2})?(?!\d)/g

/** What one block of text gets wrong: [line, what is there, what to write]. */
function findings(block) {
  const text = block.text.replace(IPV4, ' ')
  const found = []
  for (const [pattern, instead] of RULES) {
    for (const match of text.matchAll(pattern)) {
      const line = block.lines.findLast(([offset]) => offset <= match.index)[1]
      found.push([line, match[0].trim(), instead])
    }
  }
  return found
}

function checkPage(file) {
  return blocks(prose(readFileSync(file, 'utf8'))).flatMap(findings)
}

/** Every `"es": "…"` of the manifest, whatever the layout of the file. */
function checkManifest(file) {
  return readFileSync(file, 'utf8')
    .split('\n')
    .flatMap((line, index) =>
      [...line.matchAll(/"es"\s*:\s*("(?:[^"\\]|\\.)*")/g)].flatMap((match) =>
        findings({ text: JSON.parse(match[1]), lines: [[0, index + 1]] }),
      ),
    )
}

function spanishPages(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name)
    if (entry.isDirectory()) spanishPages(p, out)
    else if (/^es\.mdx?$/.test(entry.name)) out.push(p)
  }
  return out
}

const args = process.argv.slice(2)
const files = args.length ? args : [...spanishPages('content').sort(), 'manifest.json']

if (files.length === 0 || (!args.length && files.length < 2)) {
  console.error('✗ No Spanish pages found.')
  process.exit(1)
}

let total = 0
for (const file of files) {
  const found = file.endsWith('.json') ? checkManifest(file) : checkPage(file)
  found.sort((a, b) => a[0] - b[0])
  for (const [line, what, instead] of found) {
    console.error(`✗ ${file}:${line}  “${what}” → ${instead}`)
  }
  total += found.length
}

if (total > 0) {
  console.error(`\n${total} finding(s): write neutral Latin American Spanish and say "tú".`)
  process.exit(1)
}

console.log(`✓ No words from Spain in ${files.length} Spanish file(s).`)
