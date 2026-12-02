import { useEffect, useRef, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faClipboard } from '@fortawesome/pro-duotone-svg-icons'
import { faCheck } from '@fortawesome/pro-solid-svg-icons'
import style from './CopyButton.module.css'
import { copyTextToClipboard } from '../utils/clipboard'

/**
 * Button copying text to the clipboard, with a short "Copied" confirmation.
 */
const CopyButton = ({ text, label = 'Copy' }) => {
  const [copied, setCopied] = useState(false)
  const timeout = useRef(null)

  useEffect(() => () => clearTimeout(timeout.current), [])

  const copy = async () => {
    const ok = await copyTextToClipboard(text)
    if (!ok) return
    setCopied(true)
    clearTimeout(timeout.current)
    timeout.current = setTimeout(() => setCopied(false), 1500)
  }

  return (
    <button
      type='button'
      className={`${style.CopyButton} ${copied ? style.CopyButton_Copied : ''}`}
      onClick={copy}
      title='Copy to clipboard'
    >
      <FontAwesomeIcon icon={copied ? faCheck : faClipboard} className={style.CopyButton__Icon} />
      <span>{copied ? 'Copied' : label}</span>
    </button>
  )
}

export default CopyButton
