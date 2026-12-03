/**
 * Region categories: a name, a colour and the value written to the TEI
 * zone's @type. Regions store the id of their category.
 */

// Colours offered for new categories, in order.
export const PALETTE = ['#1E3E6F', '#1D9E75', '#D85A30', '#7F77DD', '#D4537E', '#BA7517', '#639922', '#185FA5']

// Without categories of your own, regions get "Region", which adds no @type.
export const DEFAULT_CATEGORIES = [{ id: 'region', name: 'Region', type: '', color: PALETTE[0] }]

const STORAGE_KEY = 'ima.categories'
const FILL_OPACITY = 0.4

/**
 * TEI @type value from a category name: lower case, no spaces
 * (teidata.enumerated must be a single token).
 * @param {string} name
 */
export const toTeiType = (name) => String(name || '')
  .normalize('NFC')
  .trim()
  .toLowerCase()
  .replace(/[\s\p{C}\p{Z}]+/gu, '-')
  .replace(/-{2,}/g, '-')
  .replace(/^-+|-+$/g, '')

const isHexColor = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)

/**
 * @param {string} hex - "#rrggbb"
 * @param {number} [alpha]
 */
export const hexToRgba = (hex, alpha = 1) => {
  const value = isHexColor(hex) ? hex : PALETTE[0]
  const [r, g, b] = [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16))
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/**
 * Drawing styles (as used by the canvas shapes) for a category.
 */
export const apparanceFor = (category) => ({
  strokeStyle: hexToRgba(category && category.color, 1),
  fillStyle: hexToRgba(category && category.color, FILL_OPACITY),
  lineWidth: 3
})

/**
 * A new category with the next free colour.
 * @param {Array} categories - existing categories
 */
export const createCategory = (categories = []) => {
  const used = new Set(categories.map(c => c.color.toUpperCase()))
  const color = PALETTE.find(c => !used.has(c.toUpperCase())) || PALETTE[categories.length % PALETTE.length]
  const names = new Set(categories.map(c => c.name))
  let number = categories.length + 1
  while (names.has(`Category ${number}`)) number++
  const name = `Category ${number}`
  return {
    id: `cat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    type: toTeiType(name),
    color
  }
}

/**
 * Validate a list of categories (from a file or the browser's storage).
 * Returns a cleaned list, or null when it is not usable.
 */
export const sanitizeCategories = (list) => {
  if (!Array.isArray(list)) return null
  const seen = new Set()
  const cleaned = list
    .filter(c => c && typeof c.id === 'string' && c.id && !seen.has(c.id) && seen.add(c.id))
    .map(c => ({
      id: c.id,
      name: String(c.name || 'Region').slice(0, 80),
      type: toTeiType(c.type || ''),
      color: isHexColor(c.color) ? c.color : PALETTE[0]
    }))
  return cleaned.length ? cleaned : null
}

/**
 * Category of a region, or null for regions without one (older files).
 */
export const categoryOf = (object, categories) =>
  (object && object.category && categories.find(c => c.id === object.category)) || null

export const loadStoredCategories = () => {
  try {
    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || 'null')
    return stored && sanitizeCategories(stored.categories)
      ? { categories: sanitizeCategories(stored.categories), current: stored.current }
      : null
  } catch (e) {
    return null
  }
}

export const storeCategories = (categories, current) => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ categories, current }))
  } catch (e) {
    // Storage may be unavailable (private mode, blocked cookies): the
    // categories still live in the project file.
  }
}
