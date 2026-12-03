import { useEffect, useMemo, useRef, useState } from 'react'
import Draggable from 'react-draggable'
import { stackoverflowLight, stackoverflowDark } from 'react-syntax-highlighter/dist/esm/styles/hljs'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faEraser, faMousePointer, faSearch, faHandPaper, faDrawSquare, faDrawPolygon } from '@fortawesome/pro-duotone-svg-icons'
import './App.css'
import Canvas from './components/Canvas'
import OpenSeaCanvas from './components/OpenSeaDragon'
import MenuBar from './components/MenuBar'
import Modal from './components/Modal'
import ModalNew from './components/ModalNew'
import ModalOpenUrl from './components/ModalOpenUrl'
import ModalWhatsNew from './components/ModalWhatsNew'
import ModalAbout from './components/ModalAbout'
import ModalFeedback from './components/ModalFeedback'
import JSONToolbar from './components/ToolbarJSON'
import config from './utils/constants/config'
import Tooltip from './components/ToolTooltip'
import { saveFile, openFile, getFileName } from './utils/fileHandling'
import TEIToolbar from './components/ToolbarTEI'
import windowStyle from './components/ToolbarWindow.module.css'
import { buildFacsimile } from './utils/tei'
import CategoryPicker from './components/CategoryPicker'
import { DEFAULT_CATEGORIES, apparanceFor, loadStoredCategories, storeCategories, sanitizeCategories } from './utils/categories'

// Order in which the code windows are stacked.
const WINDOW_ORDER = ['XML TEI', 'JSON']

const App = () => {
  // Draggable error silenter.
  const toolBar = useRef(null)
  // This state is used to store the current information about size of canvas
  // and name of the file that was used as a background image.
  const [backgroundSettings, setBackgroundSettings] = useState({
    lrx: 0, lry: 0, fileName: null, url: null, reset: true, fileNameWithoutExtension: null, iiif: null, tileSourceType: null
  })
  // IIIF Presentation manifest the current image comes from (if any).
  const [manifest, setManifest] = useState(null)
  // Store current state of the editor.
  const [currentAction, setCurrentAction] = useState({ toolName: 'hand', callback: null, event: null })
  // This state is used to store the current state of dragging, so when user
  // starts dragging the canvas does not react as if was drawing.
  const [isDragging, setisDragging] = useState(false)
  // This state is used to store all objects that were drew by user.
  const [objects, setObjects] = useState([])
  const [preloadObjects, setPreoloadObjects] = useState([])
  // Store code-block theme
  const [codeTheme, setCodeTheme] = useState(stackoverflowLight)
  // List of available tool callbacks.
  const toolCallbacks = useRef({})
  const [mode, setMode] = useState('OpenSeaCanvas')
  const [fullScreen, setFullScreen] = useState(false)
  // Region categories (name, colour, TEI @type) and the one used for new
  // regions. Remembered by the browser and saved in project files.
  const [categories, setCategories] = useState(() => {
    const stored = loadStoredCategories()
    return stored ? stored.categories : DEFAULT_CATEGORIES
  })
  const [currentCategoryId, setCurrentCategoryId] = useState(() => {
    const stored = loadStoredCategories()
    return stored && stored.categories.some(c => c.id === stored.current) ? stored.current : (stored ? stored.categories[0].id : DEFAULT_CATEGORIES[0].id)
  })
  const currentCategory = categories.find(c => c.id === currentCategoryId) || categories[0]
  useEffect(() => {
    storeCategories(categories, currentCategoryId)
  }, [categories, currentCategoryId])
  // Configuration for drew objects: the colours of the current category.
  const objectApparance = useMemo(() => apparanceFor(currentCategory), [currentCategory])
  // New regions get the current category. Regions loaded from older files
  // have category null and keep their own colours.
  useEffect(() => {
    let assigned = false
    objects.forEach(object => {
      if (object.category === undefined) {
        object.category = currentCategory.id
        assigned = true
      }
    })
    if (assigned) setObjects(state => [...state])
  }, [objects, currentCategory])
  /**
   * Remove a category; its regions move to the first remaining category.
   */
  const deleteCategory = (id) => {
    const remaining = categories.filter(c => c.id !== id)
    if (!remaining.length) return
    const used = objects.filter(object => object.category === id).length
    if (used && !window.confirm(`${used} region${used > 1 ? 's use' : ' uses'} this category. They will move to “${remaining[0].name}”. Continue?`)) return
    objects.forEach(object => {
      if (object.category === id) object.category = remaining[0].id
    })
    setObjects(state => [...state])
    setCategories(remaining)
    if (currentCategoryId === id) setCurrentCategoryId(remaining[0].id)
  }
  // Configuration for objects that are drawn on the canvas.
  const temporaryObjectApparance = useMemo(() => ({
    fillStyle: config.temporaryFill, strokeStyle: config.temporaryStrokeFill, lineWidth: 3
  }), [])
  const [modal, setModal] = useState('ModalWhatsNew')
  // Code windows; the XML TEI window is open by default.
  const [windows, setWindows] = useState([{ name: 'XML TEI', element: TEIToolbar }])
  // Menu items
  const menuItems = [{
    name: 'File',
    items: [{
      name: 'New',
      action: () => setModal('ModalNew')
    }, {
      name: 'Open...',
      action: () => openFile(loadObjectsCanvas)
    }, ...(manifest ? [{
      name: 'Choose page from manifest...',
      action: () => setModal('ModalPagePicker')
    }] : []), {}, {
      name: 'Save...',
      action: () => saveFile(
        `${backgroundSettings.fileName}.ima`, {
          objects: objects.map(obj => ({ ...obj.export, category: obj.category || null })),
          categories,
          mode: mode,
          fileName: backgroundSettings.fileName,
          backgroundURL: mode === 'Canvas' ? backgroundSettings.imgData : backgroundSettings.url,
          tileSourceType: mode === 'Canvas' ? null : backgroundSettings.tileSourceType,
          iiif: mode === 'Canvas' ? null : backgroundSettings.iiif,
          fileVersion: '1.2'
        })
    }, {}, {
      name: 'Refresh',
      action: () => window.location.reload()
    }]
  }, {
    name: 'View',
    items: [{
      name: `${fullScreen ? 'Exit' : 'Enter'} Fullscreen`,
      action: () => toggleFullScreen()
    }
    ]
  }, {
    name: 'Window',
    items: [{
      name: 'XML TEI',
      action: () => showWindow('XML TEI', TEIToolbar, code),
      status: windows.find(win => win.name === 'XML TEI')
    }, {
      name: 'JSON',
      action: () => showWindow('JSON', JSONToolbar, objects),
      status: windows.find(win => win.name === 'JSON')
    }
    ]
  }, {
    name: 'Help',
    items: [{
      name: 'What\'s New...',
      action: () => setModal('ModalWhatsNew')
    }, {}, {
      name: 'About IMA',
      action: () => setModal('ModalAbout')
    }, {}, {
      name: 'Send feedback',
      action: () => setModal('ModalFeedback')
    }, {
      name: 'GitHub',
      action: () => window.open('https://github.com/silencesys/dh--image-annotation-tool', '_blank')
    }]
  }]

  /**
   * Load file from backup
   */
  const loadObjectsCanvas = (storedFileContent) => {
    const storedData = JSON.parse(storedFileContent)
    // Reset already existing data.
    setObjects([])
    setPreoloadObjects([])
    // Load content coresponding to the file.
    if (storedData.mode === 'OpenSeaCanvas' && storedData.backgroundURL) {
      setMode('OpenSeaCanvas')
      const filename = storedData.fileName || getFileName(storedData.backgroundURL)
      setBackgroundSettings({
        url: storedData.backgroundURL,
        fileName: filename,
        iiif: storedData.iiif || null,
        tileSourceType: storedData.tileSourceType || null
      })
      setManifest(null)
      document.title = `${filename} - Image Annotation Tool`
      // toolCallbacks.current.restoreObjects(storedData.objects)
    } else if (storedData.mode === 'Canvas') {
      setMode('Canvas')
      setBackgroundSettings({ imgData: storedData.backgroundURL, fileName: storedData.fileName, reset: false, url: null, iiif: null })
      setManifest(null)
    }
    // Categories of the project (files from older versions have none) are
    // added to your own; the project's version wins for shared ones.
    const storedCategories = sanitizeCategories(storedData.categories)
    if (storedCategories) {
      setCategories(current => [
        ...storedCategories,
        ...current.filter(category => !storedCategories.some(stored => stored.id === category.id))
      ])
    }
    // Preload stored objects
    setPreoloadObjects(storedData.objects)
    // Close any modals
    setModal(null)
  }
  // Set canvas components
  const canvasComponents = {
    Canvas,
    OpenSeaCanvas
  }
  const SelectedCanvas = canvasComponents[mode]
  // Set current modal
  const modalComponents = {
    ModalNew,
    ModalOpenUrl,
    ModalPagePicker: ModalOpenUrl,
    ModalWhatsNew,
    ModalAbout,
    ModalFeedback
  }
  const SelectedModal = modalComponents[modal]
  // Close modal
  const closeModal = () => setModal(null)

  // Window visibility
  const showWindow = (windowName, element, content) => {
    if (!windows.find(win => win.name === windowName)) {
      setWindows(state => {
        // Keep a fixed order so JSON is always stacked below XML TEI.
        return [...state, { name: windowName, element, content }]
          .sort((a, b) => WINDOW_ORDER.indexOf(a.name) - WINDOW_ORDER.indexOf(b.name))
      })
    } else {
      closeWindow(windowName)
    }
  }
  const closeWindow = (windowName) => {
    setWindows(state => {
      return state.filter(win => win.name !== windowName)
    })
  }

  // Toggle app fullscreen
  const toggleFullScreen = () => {
    if (!document.fullscreenElement) {
      setFullScreen(true)
      document.documentElement.requestFullscreen()
    } else {
      if (document.exitFullscreen) {
        setFullScreen(false)
        document.exitFullscreen()
      }
    }
  }

  /**
   * Register the renderer transformer
  */
  useEffect(() => {
    // Prevent context menu from appearing.
    document.addEventListener('contextmenu', (e) => {
      e.preventDefault()
    })

    // Switch theme of the code-block.
    const preferredTheme = window.matchMedia('(prefers-color-scheme: dark)')
    if (preferredTheme.matches) {
      setCodeTheme(stackoverflowDark)
    }
    preferredTheme.addEventListener('change', (e) => {
      if (e.matches) {
        setCodeTheme(stackoverflowDark)
      } else {
        setCodeTheme(stackoverflowLight)
      }
    })

    return () => {
      document.removeEventListener('contextmenu', () => {})
    }
  }, [])

  /**
   * Choose a background file from the file system.
  */
  const handleOpenFile = (data, fileName) => {
    setObjects([])
    setPreoloadObjects([])
    setBackgroundSettings(state => ({
      ...state,
      fileName: fileName,
      imgData: data,
      // Reset the size so the new image is always fitted to the screen, even
      // when it has the same dimensions as the previous one.
      lrx: 0,
      lry: 0,
      url: null,
      iiif: null,
      tileSourceType: null,
      reset: true,
      fileNameWithoutExtension: fileName.substring(0, fileName.lastIndexOf('.'))
    }))
    document.title = `${fileName} - Image Annotation Tool`
    closeModal()
    setManifest(null)
    setMode('Canvas')
  }

  /**
   * Open a remote image (IIIF image service, image from a IIIF manifest or DZI).
   * @param {string} url - tile source URL
   * @param {object} [meta] - { fileName, iiif, tileSourceType }
   * @param {object} [sourceManifest] - parsed IIIF manifest the image comes from
   */
  const openUrl = (url, meta = {}, sourceManifest = null) => {
    if (url) {
      if (objects.length && !window.confirm('Opening another image will remove the zones marked on the current one. Continue?')) {
        return
      }
      const fileName = meta.fileName || getFileName(url)
      setObjects([])
      setPreoloadObjects([])
      setBackgroundSettings(state => ({
        ...state,
        lrx: 0,
        lry: 0,
        fileName: fileName,
        url: url,
        iiif: meta.iiif || null,
        tileSourceType: meta.tileSourceType || null
      }))
      setManifest(sourceManifest)
      document.title = `${fileName} - Image Annotation Tool`
      setMode('OpenSeaCanvas')
      setModal(null)
    }
  }
  /**
   * Select a tool from the toolbar.
   * @param {Object} event - The event that triggered the action.
   * @param {String} tool - The name of the tool to select.
   * @param {Function} [callback] - The callback to run after the tool is selected.
   */
  const selectTool = (e, toolName, callback = null) => {
    setCurrentAction({ toolName, callback, event: e })

    if (typeof callback === 'function') {
      callback(e, toolName)
    }
  }

  // The TEI <facsimile> snippet shown in the XML TEI window.
  const code = backgroundSettings.fileName
    ? buildFacsimile({ objects, backgroundSettings, categories })
    : '<!-- Open an image to get its <facsimile> markup. -->'

  const toolDescription = {
    cursor: {
      name: 'Move tool',
      description: 'Move drew objects on the canvas.',
      img: '/tooltip/cursor.gif'
    },
    zoom: {
      name: 'Zoom tool',
      description: 'Zoom in and out on an image. Hold [CTRL] or right-click to zoom out.',
      img: '/tooltip/zoom.gif'
    },
    rectangle: {
      name: 'Rectangle tool',
      description: 'Click and drag to draw a rectangle.',
      img: '/tooltip/rectangle.gif'
    },
    eraser: {
      name: 'Eraser tool',
      description: 'Click on drew objects on the canvas to remove them.',
      img: '/tooltip/eraser.gif'
    },
    hand: {
      name: 'Hand tool',
      description: 'Pans over different parts of an image',
      img: '/tooltip/pan.gif'
    },
    polygon: {
      name: 'Polygon tool',
      description: 'Click on the image to add points. Double-click to add the last point and finish the polygon (or click this button again).',
      img: '/tooltip/polygon.gif'
    }
  }

  return (
    <div className={currentAction.toolName}>
      <MenuBar menuItems={menuItems} />
      <SelectedCanvas
        currentAction={currentAction}
        objectApparance={objectApparance}
        objects={objects}
        setObjects={setObjects}
        setBackgroundSettings={setBackgroundSettings}
        backgroundSettings={backgroundSettings}
        isDragging={isDragging}
        setCurrentAction={setCurrentAction}
        toolCallbacks={toolCallbacks}
        temporaryObjectApparance={temporaryObjectApparance}
        preloadObjects={preloadObjects}
        categories={categories}
      />
      <Draggable
        onStart={() => setisDragging(true)}
        onStop={() => setisDragging(false)}
        handle='.toolsPane__Head'
        bounds='body'
        nodeRef={toolBar}
      >
        <div className='toolsPane' ref={toolBar}>
          <div className='toolsPane__Head' />
          <Tooltip tool={toolDescription.cursor}>
            <button
              onClick={(e) => selectTool(e, 'cursor')}
              className={currentAction.toolName === 'cursor' ? 'toolsPane__Confirmation' : ''}
            >
              <FontAwesomeIcon icon={faMousePointer} />
            </button>
          </Tooltip>
          <Tooltip tool={toolDescription.polygon}>
            <button
              onClick={(e) => selectTool(e, 'pathDrawing', () => toolCallbacks?.current?.drawPolygonShape?.())}
              className={currentAction.toolName === 'pathDrawing' ? 'toolsPane__Confirmation' : ''}
            >
              <FontAwesomeIcon icon={faDrawPolygon} />
            </button>
          </Tooltip>
          <Tooltip tool={toolDescription.rectangle}>
            <button
              onClick={(e) => selectTool(e, 'rectangleDrawing')}
              className={currentAction.toolName === 'rectangleDrawing' ? 'toolsPane__Confirmation' : ''}
            >
              <FontAwesomeIcon icon={faDrawSquare} />
            </button>
          </Tooltip>
          <Tooltip tool={toolDescription.eraser}>
            <button
              onClick={(e) => selectTool(e, 'erasing')}
              className={currentAction.toolName === 'erasing' ? 'toolsPane__Confirmation' : ''}
            >
              <FontAwesomeIcon icon={faEraser} />
            </button>
          </Tooltip>
          <Tooltip tool={toolDescription.hand}>
          <button
            onClick={(e) => selectTool(e, 'hand')}
            className={currentAction.toolName === 'hand' ? 'toolsPane__Confirmation' : ''}
          >
            <FontAwesomeIcon icon={faHandPaper} />
          </button>
          </Tooltip>
          <Tooltip tool={toolDescription.zoom}>
            <button
              onClick={(e) => selectTool(e, 'zoom')}
              className={currentAction.toolName === 'zoom' ? 'toolsPane__Confirmation' : ''}
            >
              <FontAwesomeIcon icon={faSearch} />
            </button>
          </Tooltip>
          <div className='toolsPane__ColorSelectGroup'>
            <CategoryPicker
              categories={categories}
              currentId={currentCategory.id}
              onSelect={setCurrentCategoryId}
              onChange={setCategories}
              onDelete={deleteCategory}
            />
          </div>
        </div>
      </Draggable>
      <div className={windowStyle.Stack}>
        {windows && windows.map(({ element: Element, content, name }) => {
          return (
            <Element
              key={name}
              name={name}
              content={objects}
              close={closeWindow.bind(null, name)}
              theme={codeTheme}
              code={code} // @TODO: Remove this when I decide how to pass other options down
              onStart={() => setisDragging(true)}
              onStop={() => setisDragging(false)}
            />
          )
        })}
      </div>
      {modal && <Modal>
        <SelectedModal
          closeModal={closeModal}
          handleOpenFile={openFile.bind(null, handleOpenFile, ['.png', '.jpg', '.gif', '.bmp'], 'image')}
          handleOpenUrl={() => setModal('ModalOpenUrl')}
          openUrl={openUrl}
          manifest={modal === 'ModalPagePicker' ? manifest : null}
          doneCallback={() => setModal('ModalNew')}
        />
      </Modal>}
    </div>
  )
}

export default App
