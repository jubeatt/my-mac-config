import { appHome, exec, readTextFile, writeTextFile } from "herdr"

export const FOLDER = "backgrounds"
export const IMAGE = /\.(jpe?g|png|webp)$/i
export const DIM_COLOR = "#181825"
export const DEFAULT_RECIPE = { dim: 75, zoom: 1, x: 0.5, y: 0.5 }

const SOURCES = `${FOLDER}/sources`
const RECIPES = `${FOLDER}/recipes.json`
const FALLBACK_ASPECT = 16 / 10

const absolute = (path) => `${appHome()}/${path}`

async function run(command, args) {
  const result = await exec(command, args)
  if (result.code !== 0)
    throw new Error(result.stderr.trim() || `${command} exited ${result.code}`)
  return result.stdout
}

async function exists(path) {
  return (await exec("test", ["-e", absolute(path)])).code === 0
}

export async function listImages() {
  const listing = await run("ls", [absolute(FOLDER)])
  return listing
    .split("\n")
    .filter((name) => IMAGE.test(name))
    .map((name) => `${FOLDER}/${name}`)
}

async function readRecipesFile() {
  const text = await readTextFile(absolute(RECIPES))
  return { text, recipes: text ? JSON.parse(text) : {} }
}

export async function readRecipes() {
  return (await readRecipesFile()).recipes
}

export async function saveRecipe(image, recipe, replacing = null) {
  const { text, recipes } = await readRecipesFile()
  if (replacing) delete recipes[replacing]
  recipes[image] = recipe
  await writeTextFile(
    absolute(RECIPES),
    JSON.stringify(recipes, null, 2) + "\n",
    text,
  )
  return recipes
}

export async function deleteImage(image) {
  const { text, recipes } = await readRecipesFile()
  const source = recipes[image]?.source
  delete recipes[image]
  if (text !== null)
    await writeTextFile(
      absolute(RECIPES),
      JSON.stringify(recipes, null, 2) + "\n",
      text,
    )
  await removeFile(image)
  const shared = Object.values(recipes).some(
    (recipe) => recipe.source === source,
  )
  if (source && !shared) await removeFile(source)
  return recipes
}

export function displayName(image) {
  return image.slice(FOLDER.length + 1).replace(/\.\d+(?=\.jpg$)/, "")
}

// The app caches images by path, so a re-rendered wallpaper needs a path it has never loaded.
export async function nextVersionPath(image) {
  const [, base, version] = image.match(/^(.*?)(?:\.(\d+))?\.jpg$/)
  for (let n = Number(version ?? 1) + 1; ; n++) {
    const candidate = `${base}.${n}.jpg`
    if (!(await exists(candidate))) return candidate
  }
}

export async function windowAspect() {
  const text = await readTextFile(absolute("window.json"))
  const bounds = text ? JSON.parse(text).bounds : null
  return bounds?.length === 4 && bounds[3] > 0
    ? bounds[2] / bounds[3]
    : FALLBACK_ASPECT
}

export async function imageSize(path) {
  const out = await run("magick", [
    "identify",
    "-format",
    "%w %h",
    `${absolute(path)}[0]`,
  ])
  const [width, height] = out.trim().split(" ").map(Number)
  return { width, height }
}

function stemOf(path) {
  const name = path.split("/").pop().replace(IMAGE, "")
  return name.replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "") || "wallpaper"
}

export async function importSource(path) {
  const stem = stemOf(path)
  const extension = path.match(IMAGE)[0].toLowerCase()
  for (let n = 1; ; n++) {
    const name = n === 1 ? stem : `${stem}-${n}`
    const image = `${FOLDER}/${name}.jpg`
    const source = `${SOURCES}/${name}${extension}`
    if ((await exists(image)) || (await exists(source))) continue
    await run("mkdir", ["-p", absolute(SOURCES)])
    await run("cp", [path, absolute(source)])
    return { image, source }
  }
}

export async function removeFile(path) {
  await run("rm", ["-f", absolute(path)])
}

export function cropBox(size, aspect, { zoom, x, y }) {
  const fitWidth = Math.min(size.width, size.height * aspect)
  const width = fitWidth / zoom
  const height = fitWidth / aspect / zoom
  return {
    left: (size.width - width) * x,
    top: (size.height - height) * y,
    width,
    height,
  }
}

export async function renderImage({ source, image, size }, aspect, recipe) {
  const box = cropBox(size, aspect, recipe)
  const geometry = `${Math.round(box.width)}x${Math.round(box.height)}+${Math.round(box.left)}+${Math.round(box.top)}`
  await run("magick", [
    `${absolute(source)}[0]`,
    "-crop",
    geometry,
    "+repage",
    "-fill",
    DIM_COLOR,
    "-colorize",
    `${recipe.dim}%`,
    "-quality",
    "90",
    absolute(image),
  ])
}
