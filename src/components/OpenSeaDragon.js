import OpenSeaDragon from 'openseadragon'
import { useEffect, useRef, useState, useMemo } from 'react'
import drawRectangle from '../utils/drawCanvas'
import overlayHandler from '../utils/handleOverlay'
import OSDRectangle from '../utils/OSDRectangle'

const OpenSeaDragonCanvas = ({
  currentAction,
  objectApparance = { fillStyle: 'red' },
  setObjects,
  backgroundSettings,
  setBackgroundSettings,
  setPreoloadObjects,
  preloadObjects
}) => {
  const [viewer, setViewer] = useState(null)
  const [openError, setOpenError] = useState(null)
  const wrapper = useRef(null)
  const cursorMap = useMemo(() => ({
    zoom: 'zoom-in',
    zoomAlt: 'zoom-out',
    hand: 'grab',
    handAlt: 'grabbing',
    pathDrawing: 'crosshair',
    rectangleDrawing: 'crosshair',
    erasing: 'default',
    cursor: 'default',
    transformation: 'default'
  }), [])

  /**
   * Initialize OpenSeadragon. The viewer is destroyed on unmount, which also
   * keeps React 18 StrictMode (mount → unmount → mount) from creating two
   * viewers in the same element.
   */
  useEffect(() => {
    const instance = OpenSeaDragon({
      id: 'openSeaDragonCanvas',
      animationTime: 0.5,
      showNavigator: false,
      showNavigationControl: false
    })
    setViewer(instance)

    return () => {
      instance.destroy()
    }
  }, [])

  /**
   * Open new image when background settings change.
  */
  useEffect(() => {
    const renderPreloaded = () => {
        viewer.clearOverlays()
        preloadObjects.forEach(object => {
          const overlayElement = document.createElement('div')
          overlayElement.style.background = object.apparance.fill
          overlayElement.style.borderWidth = object.apparance.strokeWidth
          overlayElement.style.borderStyle = 'solid'
          overlayElement.style.borderColor = object.apparance.stroke
          overlayElement.className = 'openSeaDragon__Overlay'

          const rectangle = viewer.viewport.imageToViewportRectangle(object.scaled.x, object.scaled.y, object.scaled.width, object.scaled.height)
          viewer.addOverlay(overlayElement, new OpenSeaDragon.Rect(rectangle.x, rectangle.y, rectangle.width, rectangle.height))
          const osdRectangle = new OSDRectangle(rectangle, overlayElement)
          osdRectangle.scaleWith(viewer.viewport.viewportToImageRectangle.bind(viewer.viewport))
          setObjects(objects => [...objects, osdRectangle])
        })
    }

    if (viewer && backgroundSettings.url) {
      // Images from IIIF manifests without an image service are plain images.
      const tileSource = backgroundSettings.tileSourceType === 'image'
        ? { type: 'image', url: backgroundSettings.url }
        : backgroundSettings.url
      const onOpenFailed = (event) => {
        viewer.removeHandler('open', renderPreloaded)
        setOpenError(event && event.message ? String(event.message) : 'The image could not be opened.')
      }
      setOpenError(null)
      viewer.addOnceHandler('open', renderPreloaded)
      viewer.addOnceHandler('open-failed', onOpenFailed)
      viewer.addOnceHandler('open', () => viewer.removeHandler('open-failed', onOpenFailed))
      viewer.open(tileSource)
    }
  }, [backgroundSettings.url, backgroundSettings.tileSourceType, viewer, preloadObjects, setObjects])

  /**
   * Update state of canvas - cursor and OpenSeadragon manipulation.
   */
  useEffect(() => {
    /**
     * Enable canvas panning.
     * @param {Bool} state - whether should be panning active.
    */
    const enablePan = (state) => {
      viewer.panHorizontal = state
      viewer.panVertical = state
    }
    /**
     * Enable canvas zooming.
     * @param {Bool} state - whether should be zoom active.
    */
    const enableZoom = (state) => {
      if (!state) {
        // Lock canvas on current zoom level.
        const currentScale = viewer.viewport.getZoom(true)
        viewer.viewport.maxZoomLevel = currentScale
        viewer.viewport.minZoomLevel = currentScale
        viewer.viewport.defaultZoomLevel = currentScale
        viewer.viewport.applyConstraints(true)
      } else {
        // Reset canvas to default zoom level.
        viewer.viewport.maxZoomLevel = 10
        viewer.viewport.minZoomLevel = 0.5
        viewer.zoomPerClick = 1.25
        // Make sure that scroll does not zoom.
        viewer.zoomPerScroll = 1
      }
    }
    /**
     * Enable mouse navigation on canvas.
     * @param {Bool} state - whether should be mouse enabled.
    */
    const enableMouseNav = (state) => {
      try {
        viewer.setMouseNavEnabled(state)
      } catch (e) {
        // Fail silently
      }
    }
    // Set cursor based on tool.
    wrapper.current.style.cursor = cursorMap[currentAction.toolName]
    document.addEventListener('keydown', ({ ctrlKey }) => {
      // Some tools have alternative cursors when pressed modifier key.
      if (ctrlKey) {
        try {
          wrapper.current.style.cursor =
            cursorMap[`${currentAction.toolName}Alt`] ||
            cursorMap[currentAction.toolName]
        } catch (e) {
          // Silent catch.
        }
      }
    })
    document.addEventListener('keyup', () => {
      // Reset cursor to default state.
      try {
        wrapper.current.style.cursor = cursorMap[currentAction.toolName]
      } catch (e) {
        // Silent catch.
      }
    })

    // Handle canvas state based on selected tool.
    switch (currentAction.toolName) {
      case 'rectangleDrawing':
        enableMouseNav(false)
        break
      case 'hand':
        if (viewer) {
          enablePan(true)
          enableZoom(false)
          enableMouseNav(true)
        }
        break
      case 'zoom':
        enableZoom(true)
        enablePan(false)
        enableMouseNav(true)
        break
      case 'erasing':
        enablePan(false)
        enableZoom(false)
        enableMouseNav(false)
        break
      case 'cursor':
        enablePan(false)
        enableZoom(false)
        enableMouseNav(false)
        break
      default:
        enablePan(false)
        enableZoom(false)
        enableMouseNav(false)
        // do nothing
    }

    return () => {
      document.removeEventListener('keydown', () => {})
      document.removeEventListener('keyup', () => {})
    }
  }, [currentAction, cursorMap, viewer])

  /**
   * Handle drawn object updates.
   */
  useEffect(() => {
    /**
     * Update stored object with new coords.
     * @param {Object} osdRectangle
     */
    const updateObjects = (osdRectangle) => {
      osdRectangle.overlay = osdRectangle.location.getBounds(viewer.viewport)
      osdRectangle.scaleWith(viewer.viewport.viewportToImageRectangle.bind(viewer.viewport))
      setObjects(objects => {
        objects.map(object => {
          if (object.id === osdRectangle.id) {
            object = osdRectangle
          }
          return object
        })
        return [...objects]
      })
    }
    /**
   * Remove object from the canvas.
   * @param {Object} object - The object to remove.
   * @returns {void}
   */
    const deleteObject = (osdRectangle) => {
      if (osdRectangle) {
        setObjects(state => state.filter(obj => obj.id !== osdRectangle.id))
        viewer.removeOverlay(osdRectangle.element)
      }
    }

    setObjects(objects => {
      objects.map(el => {
        el.element.dataset.tool = currentAction.toolName
        if (['erasing', 'cursor'].includes(currentAction.toolName)) {
          // Assign objects action based on tool.
          el.overlayHandler = overlayHandler(el, viewer, updateObjects, deleteObject)
        } else {
          if (el.overlayHandler && typeof el.overlayHandler.destroy === 'function') {
            try {
              // Try to remove assignment.
              el.overlayHandler.destroy()
            } catch (e) {
              // fail silently
            }
          }
        }
        return el
      })
      return [...objects]
    })
  }, [currentAction, viewer, setObjects])

  /**
   * Handle canvas state.
   */
  useEffect(() => {
    /**
     * Store information about newly created rectangle object.
     * @param {Object} rectangle
     */
    const createOSDRectangle = (rectangle) => {
      const osdRectangle = new OSDRectangle(rectangle.location, rectangle.overlayElement)
      osdRectangle.scaleWith(viewer.viewport.viewportToImageRectangle.bind(viewer.viewport))
      setObjects(objects => [...objects, osdRectangle])
    }
    /**
     * Register events that should be added to canvas when image is rendered.
     */
    let rectangleTracker = null
    const registerEventsOnCanvasOpen = () => {
      const tiledImage = viewer.world.getItemAt(0).getContentSize()
      setBackgroundSettings(state => ({ ...state, lrx: tiledImage.x, lry: tiledImage.y }))
      // Only one drawing tracker may exist, otherwise every press would
      // create several overlays.
      rectangleTracker && rectangleTracker.destroy()
      rectangleTracker = drawRectangle(viewer, createOSDRectangle)
    }
    if (viewer && viewer.world && viewer.world.getItemCount() > 0) {
      // The image is already open (e.g. the tool or colour changed), keep
      // drawing on it.
      rectangleTracker = drawRectangle(viewer, createOSDRectangle)
    }

    if (viewer) {
      viewer.addHandler('open', registerEventsOnCanvasOpen)

      if (viewer.element) {
        // Add fill and stroke color as a line width to the data of canvas
        // element as I was unable to propagate updated values anywhere else
        // in the canvas code.
        viewer.element.dataset.fillStyle = objectApparance.fillStyle
        viewer.element.dataset.strokeStyle = objectApparance.strokeStyle
        viewer.element.dataset.lineWidth = objectApparance.lineWidth
        viewer.element.dataset.tool = currentAction.toolName
      }

      // Register events that should be modified based on tool and canvas state.
      viewer.addHandler('canvas-press', (e) => {
        const { originalEvent: { ctrlKey, buttons } } = e
        switch (currentAction.toolName) {
          case 'zoom':
            if (ctrlKey || buttons === 2) {
              viewer.zoomPerClick = 0.75
              wrapper.current.style.cursor = cursorMap.zoomAlt
            } else {
              viewer.zoomPerClick = 1.25
              wrapper.current.style.cursor = cursorMap.zoom
            }
            break
          case 'hand':
            wrapper.current.style.cursor = cursorMap.handAlt
            break
          default:
            wrapper.current.style.cursor = cursorMap[currentAction.toolName]
        }
      })
      viewer.addHandler('canvas-release', (e) => {
        const { originalEvent: { ctrlKey, buttons } } = e
        switch (currentAction.toolName) {
          case 'zoom':
            if (ctrlKey || buttons === 2) {
              wrapper.current.style.cursor = cursorMap.zoomAlt
            } else {
              wrapper.current.style.cursor = cursorMap.zoom
            }
            break
          case 'hand':
            wrapper.current.style.cursor = cursorMap.hand
            break
          default:
            wrapper.current.style.cursor = cursorMap[currentAction.toolName]
        }
      })
    }

    return () => {
      rectangleTracker && rectangleTracker.destroy()
      if (viewer) {
        viewer.removeHandler('open', registerEventsOnCanvasOpen)
        viewer.removeAllHandlers('canvas-release')
        viewer.removeAllHandlers('canvas-press')
      }
    }
  }, [objectApparance, viewer, currentAction, cursorMap, setObjects, setBackgroundSettings])

  return (
    <div className='openSeaDragon' ref={wrapper}>
      <div id='openSeaDragonCanvas' className='openSeaDragon__Canvas' />
      {openError && (
        <div className='openSeaDragon__Error' role='alert'>
          <strong>The image could not be opened.</strong> {openError} Check the URL and that the server allows cross-origin (CORS) requests.
        </div>
      )}
    </div>
  )
}

export default OpenSeaDragonCanvas
