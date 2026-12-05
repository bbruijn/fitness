#!/usr/bin/env node
/**
 * Generate images with the Venice API (https://docs.venice.ai) and save them to disk.
 *
 *   npm run image -- "a matte black kettlebell, soft studio light" --out public/img/kettlebell.webp
 *   npm run image -- --models
 *
 * The key is read from VENICE_API_KEY, or else from .env.local in the project root, which git ignores.
 */
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, extname, resolve } from 'node:path'
import { parseArgs } from 'node:util'

const API = 'https://api.venice.ai/api/v1'
const DEFAULT_MODEL = 'z-image-turbo'
const FORMATS = ['webp', 'png', 'jpeg']

const HELP = `Generate images with the Venice API.

Usage
  npm run image -- "<prompt>" [options]
  npm run image -- --models

Options
  -o, --out <file>        Where to save. The extension picks the format (default: design/venice-<time>.webp)
  -m, --model <id>        Image model (default: ${DEFAULT_MODEL})
      --width <px>        Width, for models sized in pixels (default: 1024)
      --height <px>       Height, for models sized in pixels (default: 1024)
      --aspect <w:h>      Aspect ratio, for models sized by ratio (default: the model's own)
      --resolution <tier> 1K, 2K or 4K, for models that offer tiers (default: the model's own)
      --format <fmt>      webp, png or jpeg (default: from --out, else webp)
      --negative <text>   What the image should not contain
      --style <name>      Style preset, e.g. "3D Model" (see GET /image/styles)
      --seed <n>          Fixed seed, to get the same image again
      --steps <n>         Inference steps (default: the model's own)
      --cfg <n>           Prompt adherence, 0-20
      --variants <n>      Number of images, 1-4 (default: 1)
      --transparent       Transparent background (png or webp, on models that support it)
      --watermark         Keep the Venice watermark (it is hidden by default)
      --models            List the image models with price and sizing, then exit
  -h, --help              Show this help`

function fail(message) {
  console.error(`Error: ${message}`)
  process.exit(1)
}

/** Reads an option that must be a whole number, or returns undefined when it was not given. */
function int(values, name) {
  if (values[name] === undefined) return undefined
  const n = Number(values[name])
  if (!Number.isInteger(n)) fail(`--${name} must be a whole number, got "${values[name]}"`)
  return n
}

async function api(path, init = {}) {
  let response
  try {
    response = await fetch(`${API}${path}`, { ...init, signal: AbortSignal.timeout(180_000) })
  } catch (error) {
    fail(`could not reach api.venice.ai (${error.cause?.code ?? error.name}: ${error.message})`)
  }
  if (!response.ok) {
    const body = (await response.text()).slice(0, 800)
    const hint =
      response.status === 401
        ? ' Check VENICE_API_KEY.'
        : response.status === 402
          ? ' The Venice account has no balance left.'
          : ''
    fail(`Venice answered ${response.status} ${response.statusText}.${hint}\n${body}`)
  }
  return response
}

/** The image models, with their sizing constraints and prices. Readable without a key. */
async function imageModels() {
  const response = await api('/models?type=image')
  return (await response.json()).data
}

/** Lowest price in USD for one image from this model. */
function priceFrom(pricing = {}) {
  if (pricing.generation) return pricing.generation.usd
  const tiers = Object.values(pricing.resolutions ?? {}).map((tier) => tier.usd)
  return tiers.length ? Math.min(...tiers) : undefined
}

async function listModels() {
  const models = (await imageModels()).filter((model) => !model.model_spec?.offline)
  const rows = models.map((model) => {
    const { constraints = {}, pricing } = model.model_spec ?? {}
    const price = priceFrom(pricing)
    const sizing = constraints.aspectRatios
      ? `--aspect ${constraints.aspectRatios.join(' ')}` +
        (constraints.resolutions ? `  --resolution ${constraints.resolutions.join(' ')}` : '')
      : `--width --height (multiples of ${constraints.widthHeightDivisor ?? 1})`
    return [model.id, price === undefined ? '?' : `$${price}`, sizing]
  })
  const idWidth = Math.max(...rows.map((row) => row[0].length))
  for (const [id, price, sizing] of rows) console.log(`${id.padEnd(idWidth)}  ${price.padEnd(7)}  ${sizing}`)
}

/**
 * The request body for POST /image/generate. Models are sized either in pixels or by aspect ratio; Venice
 * rejects the fields of the other kind, so only the ones this model takes are sent.
 */
function buildRequest(model, prompt, values) {
  const { constraints = {} } = model.model_spec ?? {}
  if (constraints.promptCharacterLimit && prompt.length > constraints.promptCharacterLimit) {
    fail(`the prompt is ${prompt.length} characters; ${model.id} takes at most ${constraints.promptCharacterLimit}`)
  }

  const body = { model: model.id, prompt, format: values.format, hide_watermark: !values.watermark }

  if (constraints.aspectRatios) {
    if (values.width || values.height) fail(`${model.id} is sized with --aspect, not --width/--height`)
    const aspect = values.aspect ?? constraints.defaultAspectRatio
    if (aspect && !constraints.aspectRatios.includes(aspect)) {
      fail(`${model.id} has no aspect ratio ${aspect}. Choose from: ${constraints.aspectRatios.join(', ')}`)
    }
    if (aspect) body.aspect_ratio = aspect
    if (constraints.resolutions) {
      const resolution = values.resolution ?? constraints.defaultResolution
      if (resolution && !constraints.resolutions.includes(resolution)) {
        fail(`${model.id} has no resolution ${resolution}. Choose from: ${constraints.resolutions.join(', ')}`)
      }
      if (resolution) body.resolution = resolution
    } else if (values.resolution) {
      fail(`${model.id} has no resolution tiers; leave out --resolution`)
    }
  } else {
    if (values.aspect || values.resolution) fail(`${model.id} is sized with --width/--height, not --aspect/--resolution`)
    const divisor = constraints.widthHeightDivisor ?? 1
    body.width = int(values, 'width') ?? 1024
    body.height = int(values, 'height') ?? 1024
    for (const side of [body.width, body.height]) {
      if (side <= 0 || side > 4096 || side % divisor !== 0) {
        fail(`width and height must be multiples of ${divisor} between ${divisor} and 4096 for ${model.id}`)
      }
    }
  }

  if (values.transparent) {
    if (!constraints.supportsTransparentBackground) fail(`${model.id} cannot make a transparent background`)
    if (values.format === 'jpeg') fail('a transparent background needs png or webp, not jpeg')
    body.transparent_background = true
  }

  const steps = int(values, 'steps')
  if (steps !== undefined) {
    if (constraints.steps?.max && (steps < 1 || steps > constraints.steps.max)) {
      fail(`--steps must be between 1 and ${constraints.steps.max} for ${model.id}`)
    }
    body.steps = steps
  }
  if (values.cfg !== undefined) {
    const cfg = Number(values.cfg)
    if (!(cfg > 0 && cfg <= 20)) fail('--cfg must be above 0 and at most 20')
    body.cfg_scale = cfg
  }
  const seed = int(values, 'seed')
  if (seed !== undefined) body.seed = seed
  const variants = int(values, 'variants')
  if (variants !== undefined) {
    if (variants < 1 || variants > 4) fail('--variants must be between 1 and 4')
    body.variants = variants
  }
  if (values.negative) body.negative_prompt = values.negative
  if (values.style) body.style_preset = values.style
  return body
}

/** The file for image `index` of `count`: the given path, numbered when there is more than one. */
function outputPath(out, index, count) {
  if (count === 1) return out
  const extension = extname(out)
  return `${out.slice(0, out.length - extension.length)}-${index + 1}${extension}`
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string', short: 'o' },
      model: { type: 'string', short: 'm', default: DEFAULT_MODEL },
      width: { type: 'string' },
      height: { type: 'string' },
      aspect: { type: 'string' },
      resolution: { type: 'string' },
      format: { type: 'string' },
      negative: { type: 'string' },
      style: { type: 'string' },
      seed: { type: 'string' },
      steps: { type: 'string' },
      cfg: { type: 'string' },
      variants: { type: 'string' },
      transparent: { type: 'boolean', default: false },
      watermark: { type: 'boolean', default: false },
      models: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  })

  if (values.help) return console.log(HELP)
  if (values.models) return listModels()

  const prompt = positionals.join(' ').trim()
  if (!prompt) fail('give a prompt, e.g. npm run image -- "a matte black kettlebell"\n\n' + HELP)

  // The format follows the file name unless it was given outright.
  const fromName = extname(values.out ?? '').slice(1).toLowerCase().replace('jpg', 'jpeg')
  values.format ??= FORMATS.includes(fromName) ? fromName : 'webp'
  if (!FORMATS.includes(values.format)) fail(`--format must be one of ${FORMATS.join(', ')}`)
  const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')
  const out = values.out ?? `design/venice-${stamp}.${values.format === 'jpeg' ? 'jpg' : values.format}`

  if (!process.env.VENICE_API_KEY && existsSync('.env.local')) process.loadEnvFile('.env.local')
  const key = process.env.VENICE_API_KEY
  if (!key) {
    fail('VENICE_API_KEY is not set. Put VENICE_API_KEY=<your key> in .env.local, or export it in your shell.')
  }

  const model = (await imageModels()).find((candidate) => candidate.id === values.model)
  if (!model) fail(`unknown image model "${values.model}". Run: npm run image -- --models`)
  const body = buildRequest(model, prompt, values)

  console.log(`Generating with ${model.id}…`)
  const response = await api('/image/generate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const { images = [] } = await response.json()
  if (images.length === 0) fail('Venice returned no image')

  for (const [index, image] of images.entries()) {
    const file = outputPath(out, index, images.length)
    const bytes = Buffer.from(image, 'base64')
    await mkdir(dirname(resolve(file)), { recursive: true })
    await writeFile(file, bytes)
    console.log(`Saved ${file} (${Math.round(bytes.length / 1024)} kB)`)
  }
  if (response.headers.get('x-venice-is-blurred') === 'true') {
    console.warn('Note: Venice blurred this image (safe mode).')
  }
  if (response.headers.get('x-venice-is-content-violation') === 'true') {
    console.warn('Note: Venice flagged this prompt as a content violation.')
  }
}

await main()
