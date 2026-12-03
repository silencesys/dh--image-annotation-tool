import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faDownload, faTrashAlt } from '@fortawesome/pro-regular-svg-icons'
import style from './RegionToolbar.module.css'

const GAP = 8

/**
 * Small toolbar shown next to the selected region: its category, Save
 * (download the region's image) and delete.
 *
 * @param {object} props
 * @param {{left:number, top:number, right:number, bottom:number}} props.anchor - screen box of the region
 * @param {number} props.number - zone number shown in the badge
 * @param {string|null} props.categoryId
 * @param {Array} props.categories
 * @param {Function} props.onCategoryChange
 * @param {Function|null} props.onSave - async, resolves with { saved, url }; null hides Save
 * @param {Function} props.onDelete
 */
const RegionToolbar = ({ anchor, number, categoryId, categories, onCategoryChange, onSave, onDelete }) => {
  const toolbar = useRef(null)
  const [position, setPosition] = useState({ left: -9999, top: -9999 })
  const [status, setStatus] = useState({ state: 'idle' })
  const category = categories.find(c => c.id === categoryId)

  // Place the toolbar to the right of the region, or to its left / below it
  // when there is no room, always inside the window and below the menu bar.
  useLayoutEffect(() => {
    if (!anchor || !toolbar.current) return
    const { width, height } = toolbar.current.getBoundingClientRect()
    const menu = document.querySelector('[class*="MenuBar_MenuBar"]')
    const minTop = (menu ? menu.getBoundingClientRect().bottom : 0) + GAP
    let left = anchor.right + GAP
    let top = anchor.top
    if (left + width > window.innerWidth - GAP) left = anchor.left - width - GAP
    if (left < GAP) {
      left = Math.min(Math.max(anchor.left, GAP), window.innerWidth - width - GAP)
      top = anchor.bottom + GAP
    }
    top = Math.min(Math.max(top, minTop), window.innerHeight - height - GAP)
    setPosition(current => (current.left === left && current.top === top ? current : { left, top }))
  }, [anchor, status])

  const save = async () => {
    setStatus({ state: 'saving' })
    try {
      const result = await onSave()
      setStatus(result && result.saved === false
        ? { state: 'link', url: result.url }
        : { state: 'idle' })
    } catch (error) {
      setStatus({ state: 'error', message: error.message })
    }
  }

  if (!anchor) return null

  return createPortal(
    <div
      ref={toolbar}
      className={style.RegionToolbar}
      style={{ left: position.left, top: position.top }}
      role='toolbar'
      aria-label={`Region ${number}`}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className={style.Bar}>
        <span className={style.Number} style={{ backgroundColor: category ? category.color : undefined }}>{number}</span>
        <label className={style.Category}>
          <span className='sr-only'>Category</span>
          <select value={categoryId || ''} onChange={(e) => onCategoryChange(e.target.value)}>
            {!category && <option value=''>No category</option>}
            {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        {onSave && (
          <button type='button' className={style.Button} onClick={save} disabled={status.state === 'saving'} title='Download the image of this region'>
            <FontAwesomeIcon icon={faDownload} /> {status.state === 'saving' ? 'Saving…' : 'Save'}
          </button>
        )}
        <button type='button' className={`${style.Button} ${style.Delete}`} onClick={onDelete} title='Delete region' aria-label='Delete region'>
          <FontAwesomeIcon icon={faTrashAlt} />
        </button>
      </div>
      {status.state === 'link' && (
        <p className={style.Message}>
          This image server doesn't let the browser save the crop directly.{' '}
          <a href={status.url} target='_blank' rel='noopener noreferrer'>Open the region ↗</a> and save it from there.
        </p>
      )}
      {status.state === 'error' && <p className={`${style.Message} ${style.Error}`} role='alert'>{status.message}</p>}
    </div>,
    document.body
  )
}

export default RegionToolbar
