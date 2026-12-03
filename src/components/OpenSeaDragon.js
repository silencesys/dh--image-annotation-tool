import OpenSeaDragon from 'openseadragon'
import { useEffect, useRef, useState, useMemo } from 'react'
import drawRectangle from '../utils/drawCanvas'
import overlayHandler, { clearSelection, handleShapes, setSelectionListener, placeBadge, topLeftOf } from '../utils/handleOverlay'
import OSDRectangle from '../utils/OSDRectangle'
import OSDPolygon, { getSvgLayer } from '../utils/OSDPolygon'
import drawPolygon from '../utils/drawPolygon'
import { loadTileSource } from '../utils/iiif'
import { apparanceFor, categoryOf } from '../utils/categories'
import { zoneIdBase } from '../utils/tei'
import { saveIiifRegion, saveRemoteImageRegion } from '../utils/regionDownload'
import useAnchor from '../utils/useAnchor'
import RegionToolbar from './RegionToolbar'

const OpenSeaDragonCanvas = ({
  currentAction,
  objects = [],
  objectApparance = { fillStyle: 'red' },
  setObjects,
  backgroundSettings,
  setBackgroundSettings,
  setPreoloadObjects,
  preloadObjects,
  toolCallbacks,
  categories = []
}) => {
  const [viewer, setViewer] = useState(null)
  // Region selected with the move tool (its toolbar is shown).
  const [selectedId, setSelectedId] = useState(null)
  useEffect(() => {
    setSelectionListener(setSelectedId)
    return () => setSelectionListener(null)
  }, [])
  const polygonDrawer = useRef(null)
  // The polygon tool button calls this to finish the polygon being drawn.
  if (toolCallbacks) {
    toolCallbacks.current = {
      ...toolCallbacks.current,
      drawPolygonShape: () => polygonDrawer.current && polygonDrawer.current.finish()
    }
  }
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
          if (object.name === 'Polygon') {
            const layer = getSvgLayer(viewer)
            if (layer && Array.isArray(object.points) && object.points.length > 2) {
              const polygon = new OSDPolygon(layer, object.points, object.apparance)
              // Regions from files of older versions have no category.
              polygon.category = object.category || null
              setObjects(objects => [...objects, polygon])
            }
            return
          }
          if (!object.scaled) return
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
          osdRectangle.category = object.category || null
          setObjects(objects => [...objects, osdRectangle])
        })
    }

    let cancelled = false
    if (viewer && backgroundSettings.url) {
      const onOpenFailed = (event) => {
        viewer.removeHandler('open', renderPreloaded)
        setOpenError(event && event.message ? String(event.message) : 'The image could not be opened.')
      }
      setOpenError(null)
      // IIIF info.json is loaded first (through the CORS proxy if needed);
      // images from manifests without an image service are plain images.
      loadTileSource(backgroundSettings.url, backgroundSettings.tileSourceType)
        .then(tileSource => {
          if (cancelled) return
          viewer.addOnceHandler('open', renderPreloaded)
          viewer.addOnceHandler('open-failed', onOpenFailed)
          viewer.addOnceHandler('open', () => viewer.removeHandler('open-failed', onOpenFailed))
          viewer.open(tileSource)
        })
        .catch(error => {
          if (!cancelled) setOpenError(error.message)
        })
    }
    return () => {
      cancelled = true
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
   * Handle drawn object updates: attach select / move / resize / erase
   * behaviour to the rectangles while the move or eraser tool is active.
   */
  useEffect(() => {
    if (!viewer) return
    const interactive = ['erasing', 'cursor'].includes(currentAction.toolName)
    /**
     * Store new coordinates of a moved or resized rectangle.
     * @param {Object} osdRectangle
     */
    const updateObjects = (object) => {
      if (typeof object.scaleWith === 'function') {
        object.scaleWith(viewer.viewport.viewportToImageRectangle.bind(viewer.viewport))
      }
      setObjects(state => [...state])
    }
    /**
     * Remove object from the canvas.
     * @param {Object} osdRectangle - The object to remove.
     */
    const deleteObject = (object) => {
      if (object) {
        object.overlayHandler && object.overlayHandler.destroy()
        object.overlayHandler = null
        setObjects(state => state.filter(obj => obj.id !== object.id))
        if (object.badge) viewer.removeOverlay(object.badge)
        if (object.name === 'Polygon') {
          object.remove()
        } else {
          viewer.removeOverlay(object.element)
        }
      }
    }

    // Polygons share one tracker on their SVG layer.
    const layer = interactive ? getSvgLayer(viewer) : null
    const shapesTracker = layer && handleShapes(layer, viewer, (id) => objects.find(object => object.id === id), updateObjects, deleteObject)

    objects.forEach(object => {
      if (!object.element || object.name === 'Polygon') return
      object.element.dataset.tool = currentAction.toolName
      if (interactive && !object.overlayHandler) {
        object.overlayHandler = overlayHandler(object, viewer, updateObjects, deleteObject)
      } else if (!interactive && object.overlayHandler) {
        try {
          object.overlayHandler.destroy()
        } catch (e) {
          // fail silently
        }
        object.overlayHandler = null
      }
    })
    if (currentAction.toolName !== 'cursor') {
      clearSelection()
    }

    /**
     * Delete the selected rectangle with the Delete / Backspace key.
     */
    const onKeyDown = (e) => {
      if (currentAction.toolName !== 'cursor' || !['Delete', 'Backspace'].includes(e.key)) return
      if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return
      const selected = objects.find(object => object.element && object.element.classList.contains('is-selected'))
      if (selected) {
        e.preventDefault()
        deleteObject(selected)
      }
    }
    /**
     * Pressing outside of a shape deselects it.
     */
    const onPointerDown = (e) => {
      if (!(e.target && e.target.closest && e.target.closest('.ima-selectable, .openSeaDragon__VertexHandle'))) {
        clearSelection()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    viewer.element && viewer.element.addEventListener('pointerdown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      viewer.element && viewer.element.removeEventListener('pointerdown', onPointerDown)
      shapesTracker && shapesTracker.destroy()
    }
  }, [currentAction.toolName, viewer, objects, setObjects])

  /**
   * Polygon drawing: one drawer per opened image.
   */
  useEffect(() => {
    if (!viewer) return
    const setup = () => {
      polygonDrawer.current && polygonDrawer.current.destroy()
      polygonDrawer.current = drawPolygon(viewer, (polygon) => setObjects(objects => [...objects, polygon]))
    }
    if (viewer.world && viewer.world.getItemCount() > 0) setup()
    viewer.addHandler('open', setup)
    return () => {
      viewer.removeHandler('open', setup)
      polygonDrawer.current && polygonDrawer.current.destroy()
      polygonDrawer.current = null
    }
  }, [viewer, setObjects])

  /**
   * Switching to another tool finishes the polygon being drawn.
   */
  useEffect(() => {
    if (currentAction.toolName !== 'pathDrawing' && polygonDrawer.current) {
      polygonDrawer.current.finish()
    }
  }, [currentAction.toolName])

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
    const polygonHandlers = {
      click: (event) => polygonDrawer.current && polygonDrawer.current.click(event),
      move: (event) => polygonDrawer.current && polygonDrawer.current.move(event)
    }
    const registerEventsOnCanvasOpen = () => {
      const tiledImage = viewer.world.getItemAt(0).getContentSize()
      setBackgroundSettings(state => ({ ...state, lrx: tiledImage.x, lry: tiledImage.y }))
      // Only one drawing tracker may exist, otherwise every press would
      // create several overlays.
      rectangleTracker && rectangleTracker.destroy()
      rectangleTracker = drawRectangle(viewer, createOSDRectangle, polygonHandlers)
    }
    if (viewer && viewer.world && viewer.world.getItemCount() > 0) {
      // The image is already open (e.g. the tool or colour changed), keep
      // drawing on it.
      rectangleTracker = drawRectangle(viewer, createOSDRectangle, polygonHandlers)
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

  /**
   * Colours from the regions' categories and the zone number badges.
   */
  useEffect(() => {
    if (!viewer || !viewer.world || !viewer.world.getItemCount()) return
    objects.forEach((object, index) => {
      if (!object.element) return
      const category = categoryOf(object, categories)
      if (category) {
        const { strokeStyle, fillStyle } = apparanceFor(category)
        if (object.name === 'Polygon') {
          object.element.setAttribute('stroke', strokeStyle)
          object.element.setAttribute('fill', fillStyle)
        } else {
          object.element.style.borderColor = strokeStyle
          object.element.style.background = fillStyle
        }
      }
      const color = object.name === 'Polygon' ? object.element.getAttribute('stroke') : object.element.style.borderColor
      if (object.name !== 'Polygon') object.element.style.color = color
      if (!object.badge) {
        object.badge = document.createElement('div')
        object.badge.className = 'openSeaDragon__Badge'
      }
      object.badge.textContent = String(index + 1)
      object.badge.style.backgroundColor = color
      placeBadge(viewer, object, topLeftOf(viewer, object))
    })
  }, [objects, categories, viewer])

  /**
   * Toolbar of the selected region.
   */
  const selectedObject = currentAction.toolName === 'cursor' ? objects.find(object => object.id === selectedId) : null
  const selectedIndex = selectedObject ? objects.indexOf(selectedObject) : -1
  useEffect(() => {
    if (selectedId && !objects.some(object => object.id === selectedId)) setSelectedId(null)
  }, [objects, selectedId])
  const anchor = useAnchor(() => {
    const object = objects.find(item => item.id === selectedId)
    if (!object || !object.element || !object.element.isConnected) return null
    return object.element.getBoundingClientRect()
  }, Boolean(selectedObject))

  /**
   * Save the selected region's image: cropped by the IIIF image server, or
   * from the plain image of a IIIF canvas. Not available for DZI images.
   */
  const { iiif, tileSourceType } = backgroundSettings
  const geometryOfSelected = () => {
    if (selectedObject.name === 'Polygon') return { type: 'polygon', points: selectedObject.points }
    const { x, y, rx, ry } = selectedObject.scaled
    return { type: 'rect', x, y, width: rx - x, height: ry - y }
  }
  const httpsOnHttpsPage = (url) => (window.location.protocol === 'https:' && url.startsWith('http://') ? `https://${url.slice(7)}` : url)
  let saveSelected = null
  if (selectedObject && iiif && iiif.serviceId) {
    saveSelected = () => saveIiifRegion({
      serviceId: httpsOnHttpsPage(iiif.serviceId),
      version: iiif.serviceVersion,
      geometry: geometryOfSelected(),
      width: backgroundSettings.lrx,
      height: backgroundSettings.lry,
      fileName: `${zoneIdBase(backgroundSettings)}--${selectedIndex + 1}`
    })
  } else if (selectedObject && tileSourceType === 'image') {
    saveSelected = () => saveRemoteImageRegion({
      url: backgroundSettings.url,
      geometry: geometryOfSelected(),
      fileName: `${zoneIdBase(backgroundSettings)}--${selectedIndex + 1}`
    })
  }

  const removeSelected = () => {
    if (!selectedObject || !viewer) return
    selectedObject.overlayHandler && selectedObject.overlayHandler.destroy()
    selectedObject.overlayHandler = null
    if (selectedObject.badge) viewer.removeOverlay(selectedObject.badge)
    if (selectedObject.name === 'Polygon') {
      selectedObject.remove()
    } else {
      viewer.removeOverlay(selectedObject.element)
    }
    setObjects(state => state.filter(obj => obj.id !== selectedObject.id))
    clearSelection()
  }

  return (
    <div className='openSeaDragon' ref={wrapper}>
      <div id='openSeaDragonCanvas' className='openSeaDragon__Canvas' />
      {openError && (
        <div className='openSeaDragon__Error' role='alert'>
          <strong>The image could not be opened.</strong> {openError} Check the URL and that the server allows cross-origin (CORS) requests.
        </div>
      )}
      {selectedObject && (
        <RegionToolbar
          key={selectedObject.id}
          anchor={anchor}
          number={selectedIndex + 1}
          categoryId={selectedObject.category}
          categories={categories}
          onCategoryChange={(id) => {
            selectedObject.category = id
            setObjects(state => [...state])
          }}
          onSave={saveSelected}
          onDelete={removeSelected}
        />
      )}
    </div>
  )
}

export default OpenSeaDragonCanvas
