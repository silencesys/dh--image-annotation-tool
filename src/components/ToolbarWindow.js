import { useRef, useState } from 'react'
import Draggable from 'react-draggable'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faTimes } from '@fortawesome/pro-regular-svg-icons'
import style from './ToolbarWindow.module.css'

const ToolbarWindow = ({ children, closeToolbar = () => {}, name = 'Placeholder', onStart, onStop, actions = null }) => {
  const idName = name.replace(' ', '_')
  // Passing nodeRef avoids the deprecated findDOMNode in react-draggable.
  const windowRef = useRef(null)
  // Drag limits (in react-draggable's translate coordinates), computed when a
  // drag starts so the window can go anywhere on screen below the menu bar.
  const [bounds, setBounds] = useState(undefined)

  const handleStart = (e, data) => {
    const rect = windowRef.current.getBoundingClientRect()
    const menu = document.querySelector('[class*="MenuBar_MenuBar"]')
    const top = menu ? menu.getBoundingClientRect().bottom : 0
    const limits = {
      left: data.x - rect.left,
      top: data.y - (rect.top - top),
      right: data.x + (window.innerWidth - rect.right),
      bottom: data.y + (window.innerHeight - rect.bottom)
    }
    // A window taller or wider than the screen can still be moved.
    limits.right = Math.max(limits.right, limits.left)
    limits.bottom = Math.max(limits.bottom, limits.top)
    setBounds(limits)
    onStart && onStart(e, data)
  }
  return (
    <Draggable
      bounds={bounds}
      handle={`#window_${idName}`}
      cancel='button'
      onStart={handleStart}
      onStop={onStop}
      nodeRef={windowRef}
    >
      <div className={style.Window} ref={windowRef}>
        <div id={`window_${idName}`} className={style.Title}>
          <h4>{name}</h4>
          <div className={style.Actions}>
            {actions}
            <button className={style.Close} onClick={closeToolbar} aria-label={`Close ${name}`}>
              <FontAwesomeIcon icon={faTimes} />
            </button>
          </div>
        </div>
        <div className={style.Content}>
          {children}
        </div>
      </div>
    </Draggable>
  )
}

export default ToolbarWindow
