import { useEffect, useMemo, useRef, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faTimes } from '@fortawesome/pro-regular-svg-icons'
import style from './ModalOpenUrl.module.css'
import { resolveIiifUrl, canvasFileName } from '../utils/iiif'
import { getFileName } from '../utils/fileHandling'

/**
 * Open a high-resolution source from a URL.
 *
 * Accepts IIIF Presentation 3 (and 2) manifests, IIIF Image API 2/3
 * info.json and Deep Zoom (DZI) descriptors. When a manifest is opened the
 * user picks the canvas (page) to annotate.
 */
const ModalOpenUrl = ({
  closeModal = () => {},
  openUrl = () => {},
  manifest: initialManifest = null
}) => {
  const [url, setUrl] = useState('')
  const [status, setStatus] = useState({ state: 'idle', message: null })
  const [manifest, setManifest] = useState(initialManifest)
  const [filter, setFilter] = useState('')
  const input = useRef(null)

  useEffect(() => {
    input.current && input.current.focus()
  }, [])

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.code === 'Escape') closeModal()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [closeModal])

  const submit = async (e) => {
    e && e.preventDefault()
    const target = url.trim()
    if (!target) return
    setStatus({ state: 'loading', message: null })
    try {
      const result = await resolveIiifUrl(target)
      if (result.kind === 'manifest') {
        if (!result.manifest.canvases.length) {
          throw new Error('The manifest does not contain any canvases.')
        }
        setStatus({ state: 'idle', message: null })
        if (result.manifest.canvases.length === 1) {
          openCanvas(result.manifest, result.manifest.canvases[0])
        } else {
          setManifest(result.manifest)
        }
      } else if (result.kind === 'image') {
        openUrl(target, {
          fileName: getFileName(result.info.serviceId),
          iiif: { ...result.info }
        })
      } else {
        openUrl(target, { fileName: getFileName(target) })
      }
    } catch (error) {
      setStatus({ state: 'error', message: error.message })
    }
  }

  const openCanvas = (selectedManifest, canvas) => {
    if (!canvas.image) {
      setStatus({ state: 'error', message: `“${canvas.label}” has no image that can be opened.` })
      return
    }
    const { image } = canvas
    openUrl(typeof image.tileSource === 'string' ? image.tileSource : image.imageUrl, {
      fileName: canvasFileName(selectedManifest, canvas),
      tileSourceType: typeof image.tileSource === 'string' ? 'iiif' : 'image',
      iiif: {
        manifestId: selectedManifest.id,
        manifestLabel: selectedManifest.label,
        manifestVersion: selectedManifest.version,
        canvasId: canvas.id,
        canvasLabel: canvas.label,
        canvasIndex: canvas.index,
        serviceId: image.serviceId,
        serviceVersion: image.serviceVersion,
        imageUrl: image.imageUrl
      }
    }, selectedManifest)
  }

  const visibleCanvases = useMemo(() => {
    if (!manifest) return []
    const query = filter.trim().toLowerCase()
    return query
      ? manifest.canvases.filter(canvas => canvas.label.toLowerCase().includes(query))
      : manifest.canvases
  }, [manifest, filter])

  if (manifest) {
    return (
      <div className={`Modal__Content ${style.ModalOpenUrl__Picker}`}>
        <div className='Modal__TitleBar'>
          <h1 className='Modal__Title'>
            Choose a page – {manifest.label}
          </h1>
          <button className='Modal__CloseButton' onClick={closeModal} aria-label='Close'>
            <FontAwesomeIcon icon={faTimes} />
          </button>
        </div>
        <div className={style.ModalOpenUrl__PickerHead}>
          <input
            className={style.ModalOpenUrl__Input}
            type='search'
            placeholder={`Filter ${manifest.canvases.length} pages by label…`}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            autoFocus
          />
        </div>
        {status.state === 'error' && <p className={style.ModalOpenUrl__Error} role='alert'>{status.message}</p>}
        <ul className={style.ModalOpenUrl__Grid}>
          {visibleCanvases.map(canvas => (
            <li key={`${canvas.id}-${canvas.index}`}>
              <button
                className={style.ModalOpenUrl__Canvas}
                onClick={() => openCanvas(manifest, canvas)}
                disabled={!canvas.image}
                title={canvas.image ? canvas.label : 'No image available'}
              >
                <span className={style.ModalOpenUrl__Thumb}>
                  {canvas.thumbnail && (
                    <img
                      src={canvas.thumbnail}
                      alt=''
                      loading='lazy'
                      onError={(e) => { e.currentTarget.style.visibility = 'hidden' }}
                    />
                  )}
                </span>
                <span className={style.ModalOpenUrl__Label}>{canvas.label}</span>
              </button>
            </li>
          ))}
        </ul>
        {!initialManifest && (
          <button className={style.ModalOpenUrl__LinkButton} onClick={() => { setManifest(null); setFilter('') }}>
            ← Open a different URL
          </button>
        )}
      </div>
    )
  }

  return (
    <div className='Modal__Content'>
      <div className='Modal__TitleBar'>
        <h1 className='Modal__Title'>
          Open High resolution source
        </h1>
        <button className='Modal__CloseButton' onClick={closeModal} aria-label='Close'>
          <FontAwesomeIcon icon={faTimes} />
        </button>
      </div>
      <form onSubmit={submit}>
        <input
          ref={input}
          className={style.ModalOpenUrl__Input}
          type='url'
          placeholder='https://'
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          aria-label='URL of a IIIF manifest, IIIF image or DZI file'
        />
        <p className={style.ModalOpenUrl__Hint}>
          Paste a IIIF manifest, a IIIF image <code>info.json</code> or a DZI file.
        </p>
        {status.state === 'error' && <p className={style.ModalOpenUrl__Error} role='alert'>{status.message}</p>}
        <button className={style.ModalOpenUrl__Button} type='submit' disabled={status.state === 'loading'}>
          {status.state === 'loading' ? 'Loading…' : 'Open'}
        </button>
      </form>
    </div>
  )
}

export default ModalOpenUrl
