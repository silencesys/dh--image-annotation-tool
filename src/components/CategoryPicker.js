import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faPen, faPlus, faTrashAlt, faCheck } from '@fortawesome/pro-regular-svg-icons'
import style from './CategoryPicker.module.css'
import { createCategory, toTeiType } from '../utils/categories'

/**
 * Category picker of the left toolbar: chooses the category of new regions
 * and lets the user add, rename, recolour and remove categories.
 */
const CategoryPicker = ({ categories, currentId, onSelect, onChange, onDelete }) => {
  const [open, setOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const root = useRef(null)
  const popover = useRef(null)
  const [position, setPosition] = useState(null)
  const current = categories.find(c => c.id === currentId) || categories[0]

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e) => {
      const inside = (root.current && root.current.contains(e.target)) || (popover.current && popover.current.contains(e.target))
      if (!inside) {
        setOpen(false)
        setEditingId(null)
      }
    }
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setOpen(false)
        setEditingId(null)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  // The popover is rendered outside the toolbar (so the toolbar's styles do
  // not apply to it), next to the swatch and inside the window.
  useLayoutEffect(() => {
    if (!open || !root.current) return
    const place = () => {
      const trigger = root.current.getBoundingClientRect()
      const height = popover.current ? popover.current.offsetHeight : 0
      const top = Math.max(8, Math.min(trigger.bottom - height, window.innerHeight - height - 8))
      setPosition({ left: trigger.right + 16, top })
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [open, categories, editingId])

  const update = (id, changes) => {
    onChange(categories.map(category => {
      if (category.id !== id) return category
      const next = { ...category, ...changes }
      // The TEI value follows the name until it is edited by hand.
      if ('name' in changes && category.type === toTeiType(category.name) && category.id !== 'region') {
        next.type = toTeiType(changes.name)
      }
      if ('type' in changes) next.type = toTeiType(changes.type)
      return next
    }))
  }

  const add = () => {
    const category = createCategory(categories)
    onChange([...categories, category])
    onSelect(category.id)
    setEditingId(category.id)
  }

  return (
    <div className={style.CategoryPicker} ref={root}>
      <button
        type='button'
        className={`toolsPane__ColorSelect ${style.Trigger}`}
        style={{ backgroundColor: current.color }}
        onClick={() => setOpen(value => !value)}
        aria-haspopup='dialog'
        aria-expanded={open}
        title={`Category for new regions: ${current.name}`}
        aria-label={`Category for new regions: ${current.name}`}
      />
      {open && createPortal(
        <div
          className={style.Popover}
          ref={popover}
          role='dialog'
          aria-label='Region categories'
          style={position ? { left: position.left, top: position.top } : { visibility: 'hidden' }}
        >
          <div className={style.Head}>Category for new regions</div>
          <ul className={style.List}>
            {categories.map(category => (
              <li key={category.id} className={style.Item}>
                {editingId === category.id
                  ? (
                    <div className={style.Edit}>
                      <label className={style.Field}>
                        <span>Name</span>
                        <input
                          type='text'
                          value={category.name}
                          onChange={(e) => update(category.id, { name: e.target.value })}
                          autoFocus
                        />
                      </label>
                      <div className={style.Row}>
                        <label className={style.Field}>
                          <span>Colour</span>
                          <input
                            type='color'
                            value={category.color}
                            onChange={(e) => update(category.id, { color: e.target.value })}
                          />
                        </label>
                        <label className={`${style.Field} ${style.Grow}`}>
                          <span>TEI @type</span>
                          <input
                            type='text'
                            value={category.type}
                            placeholder='none'
                            onChange={(e) => update(category.id, { type: e.target.value })}
                          />
                        </label>
                      </div>
                      <div className={style.Actions}>
                        {categories.length > 1 && (
                          <button type='button' className={style.Danger} onClick={() => { onDelete(category.id); setEditingId(null) }}>
                            <FontAwesomeIcon icon={faTrashAlt} /> Remove
                          </button>
                        )}
                        <button type='button' className={style.Done} onClick={() => setEditingId(null)}>Done</button>
                      </div>
                    </div>
                    )
                  : (
                    <div className={`${style.Option} ${category.id === current.id ? style.Selected : ''}`}>
                      <button
                        type='button'
                        className={style.Choose}
                        onClick={() => { onSelect(category.id); setOpen(false) }}
                      >
                        <span className={style.Swatch} style={{ backgroundColor: category.color }} />
                        <span className={style.Name}>{category.name}</span>
                        <span className={style.Type}>{category.type || 'no @type'}</span>
                        {category.id === current.id && <FontAwesomeIcon icon={faCheck} className={style.Check} />}
                      </button>
                      <button type='button' className={style.Icon} onClick={() => setEditingId(category.id)} aria-label={`Edit ${category.name}`} title='Edit'>
                        <FontAwesomeIcon icon={faPen} />
                      </button>
                    </div>
                    )}
              </li>
            ))}
          </ul>
          <button type='button' className={style.Add} onClick={add}>
            <FontAwesomeIcon icon={faPlus} /> Add category
          </button>
        </div>,
        document.body
      )}
    </div>
  )
}

export default CategoryPicker
