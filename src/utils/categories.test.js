import { toTeiType, createCategory, sanitizeCategories, apparanceFor, hexToRgba, DEFAULT_CATEGORIES } from './categories'

describe('categories', () => {
  it('turns names into TEI @type values', () => {
    expect(toTeiType('Text block')).toBe('text-block')
    expect(toTeiType('  Žaltář  initial ')).toBe('žaltář-initial')
    expect(toTeiType('')).toBe('')
  })
  it('creates categories with unused colours and names', () => {
    const first = createCategory(DEFAULT_CATEGORIES)
    expect(first.color).not.toBe(DEFAULT_CATEGORIES[0].color)
    expect(first.name).toBe('Category 2')
    expect(first.type).toBe('category-2')
    const second = createCategory([...DEFAULT_CATEGORIES, first])
    expect(second.color).not.toBe(first.color)
    expect(second.id).not.toBe(first.id)
  })
  it('cleans categories from files', () => {
    expect(sanitizeCategories(null)).toBe(null)
    expect(sanitizeCategories([])).toBe(null)
    expect(sanitizeCategories([{ id: 'a', name: 'A', type: 'Has Space', color: 'red' }, { id: 'a', name: 'dup' }, { name: 'no id' }]))
      .toEqual([{ id: 'a', name: 'A', type: 'has-space', color: DEFAULT_CATEGORIES[0].color }])
  })
  it('derives drawing styles from the colour', () => {
    expect(hexToRgba('#1D9E75', 0.5)).toBe('rgba(29, 158, 117, 0.5)')
    expect(apparanceFor({ color: '#1D9E75' })).toEqual({ strokeStyle: 'rgba(29, 158, 117, 1)', fillStyle: 'rgba(29, 158, 117, 0.4)', lineWidth: 3 })
  })
})
