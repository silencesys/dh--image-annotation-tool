import { useEffect, useMemo, useRef, useState } from 'react'
import { renderer } from './../utils/transformer'
import Rectangle from './../utils/Rectangle'
import Polygon from './../utils/Polygon'
import { geometryOf, withGeometry, pathOf, handlesOf, handleAt, transformGeometry, HANDLE_CURSORS } from './../utils/canvasShapes'
import { removeDuplicatePoints } from './../utils/points'
import { apparanceFor, categoryOf } from './../utils/categories'
import { zoneIdBase } from './../utils/tei'
import { saveLocalRegion } from './../utils/regionDownload'
import useAnchor from './../utils/useAnchor'
import RegionToolbar from './RegionToolbar'

// Size of selection handles and their hit area, in screen pixels.
const HANDLE_SIZE_PX = 10
const HANDLE_HIT_PX = 8
// Smallest rectangle side when resizing, in screen pixels.
const MIN_SIZE_PX = 6
// Polygon points closer than this (in screen pixels) are merged, e.g. the
// two clicks of a double-click.
const DUPLICATE_DISTANCE_PX = 4

const Canvas = ({
  currentAction,
  setCurrentAction,
  isDragging,
  objects,
  setObjects,
  backgroundSettings,
  setBackgroundSettings,
  toolCallbacks,
  objectApparance,
  temporaryObjectApparance,
  preloadObjects,
  categories = []
}) => {
  // This layer is used to store the background image
  const backgroundLayer = useRef()
  // This layer is used to store the user's drawings
  const storageLayer = useRef()
  // Store points that are used to draw a non rectangular shape.
  const [points, setPoints] = useState([])
  // This layer is used for drawing.
  const drawingLayer = useRef()
  // This is a wrapper for the canvas element that is used for transformations.
  const canvasWrapper = useRef()
  // This state is used to store selected position for the rectangle drawing.
  const [rectCoords, setRectCoords] = useState({ x: 0, y: 0, w: 0, h: 0 })
  // This state is used to store the current state of drawing - eg. whether it
  // is in progress or not.
  const [isDrawing, setIsDrawing] = useState(false)
  // Store instance of transformer renderer which is used for canvas dragging.
  const instance = useRef()
  // Store instance of image editor.
  const imageEditor = useRef()
  // Set global scale for the canvas.
  const [scale, setScale] = useState(1)
  // Store current state of the editor.
  // Shape selected with the move tool and shape under the pointer.
  const [selectedId, setSelectedId] = useState(null)
  const [hoveredId, setHoveredId] = useState(null)
  // Shape being moved / resized: { id, grip, start, startPoint, geometry }.
  const shapeDrag = useRef(null)
  // Pointer position while a polygon is being drawn.
  const polygonCursor = useRef(null)
  // Cursor map for certain actions.
  const cursorMap = useMemo(() => ({
    zoom: 'zoom-in',
    zoomAlt: 'zoom-out',
    hand: 'grab',
    pathDrawing: 'crosshair',
    rectangleDrawing: 'crosshair',
    erasing: 'default',
    cursor: 'default',
    transformation: 'default'
  }), [])
  // List of available callbacks for actions in the editor.
  toolCallbacks.current = {
    drawPolygonShape: () => {
      // Points are stored in screen pixels relative to the image.
      const cleaned = removeDuplicatePoints(points, DUPLICATE_DISTANCE_PX)
      if (cleaned.length > 2) {
        const path = new Polygon(cleaned, scale, objectApparance)
        setObjects(state => [...state, path])
        setPoints([])
      }
    },
    handleResetCanvas: () => {
      setObjects([])
      setPoints([])
    }
  }

  /**
   * Register the renderer transformer
  */
  useEffect(() => {
    instance.current = renderer({
      scaleSensitivity: 50,
      minScale: 0.1,
      maxScale: 2,
      element: document.getElementById('imageEditor_Canvas')
    })
    imageEditor.current = document.getElementById('imageEditor')
    canvasWrapper.current.addEventListener('scalechange', (e) => {
      setScale(e.detail.scale)
    })

    const canvas = canvasWrapper.current
    return () => {
      canvas.removeEventListener('scalechange', (e) => {})
    }
  }, [])

  useEffect(() => {
    const storeMethods = {
      rectangle: (rect) => {
        return new Rectangle({ x: rect.x, y: rect.y, width: rect.width, height: rect.height }, rect.scale, rect.apperance)},
      polygon: (poly) => {
        return new Polygon(poly.points, poly.scale, poly.apperance)
      }
    }
    const savedObjects = preloadObjects.map(object => {
      const created = storeMethods[object.name.toLowerCase()](object)
      // Regions from files of older versions have no category.
      created.category = object.category || null
      return created
    })

    setObjects(savedObjects)
  }, [preloadObjects, setObjects])

  /**
   * Change cursor when tools are selected.
   */
  useEffect(() => {
    canvasWrapper.current.style.cursor = cursorMap[currentAction.toolName]
    document.addEventListener('keydown', ({ ctrlKey }) => {
      if (ctrlKey) {
        try {
          canvasWrapper.current.style.cursor = cursorMap[`${currentAction.toolName}Alt`] || cursorMap[currentAction.toolName]
        } catch (e) {
          // Silent catch.
        }
      }
    })
    document.addEventListener('keyup', () => {
      try {
        canvasWrapper.current.style.cursor = cursorMap[currentAction.toolName]
      } catch (e) {
        // Silent catch.
      }
    })

    return () => {
      document.removeEventListener('keydown', () => {})
      document.removeEventListener('keyup', () => {})
    }
  }, [currentAction.toolName, cursorMap, canvasWrapper])

  useEffect(() => {
    const backgroundActions = ['transformation', 'erasing', 'cursor']
    // Move the storage canvas to front, so user can delete it's content.
    if (backgroundActions.includes(currentAction.toolName)) {
      try {
        storageLayer.current.style.zIndex = '1'
      } catch (e) {
        // Silent catch.
      }
    } else {
      try {
        storageLayer.current.style.zIndex = '0'
      } catch (e) {
        // Silent catch.
      }
    }
  }, [storageLayer, currentAction.toolName])

  useEffect(() => {
  /**
   * Draw image in the background layer.
   * @param {string} url
   * @returns {void}
   */
    const drawImageInBackgroundLayer = (url) => {
      const image = new Image()
      image.src = url
      try {
        image.onload = () => {
          const { naturalHeight, naturalWidth } = image
          // Set size for each layer of the drawing board.
          backgroundLayer.current.height = naturalHeight
          backgroundLayer.current.width = naturalWidth
          drawingLayer.current.height = naturalHeight
          drawingLayer.current.width = naturalWidth
          storageLayer.current.height = naturalHeight
          storageLayer.current.width = naturalWidth

          const context = backgroundLayer.current.getContext('2d', { alpha: false })
          context.imageSmoothingEnabled = false
          context.drawImage(image, 0, 0, naturalWidth, naturalHeight)

          canvasWrapper.current.style.display = 'block'
          setBackgroundSettings(state => ({ ...state, lrx: naturalWidth, lry: naturalHeight }))
        }
      } catch (e) {
        // @TODO: add fail
      }
    }
    drawImageInBackgroundLayer(backgroundSettings.imgData)
    if (backgroundSettings.reset) {
      toolCallbacks.current.handleResetCanvas()
    }
  }, [backgroundSettings.imgData, setBackgroundSettings, toolCallbacks, backgroundSettings.reset])

  /**
   * Scale and position the canvas when the image is loaded.
  */
  useEffect(() => {
    if (backgroundSettings.lry && backgroundSettings.lrx) {
      instance.current.panTo({ originX: -(backgroundSettings.lrx / 2) + (window.innerWidth / 2), originY: -(backgroundSettings.lry / 2) + (window.innerHeight / 2), scale: 1 })
      const scaleWidth = (window.innerWidth - 100) / backgroundSettings.lrx
      const scaleHeight = (window.innerHeight - 100) / backgroundSettings.lry
      const scale = Math.min(scaleWidth, scaleHeight)
      instance.current.zoomTo({ newScale: scale, x: window.innerWidth / 2, y: window.innerHeight / 2 })
    }
  }, [backgroundSettings.lry, backgroundSettings.lrx])

  /**
   * Register an effect that will be triggered each time an array of drawn objects
   * changes.
   */
  /**
   * Draw all shapes on the storage layer and the selection (handles and the
   * shape being dragged) on the drawing layer.
   */
  const drawShape = (context, geometry, { strokeStyle, fillStyle, lineWidth }) => {
    const path = pathOf(geometry)
    context.lineWidth = lineWidth
    context.strokeStyle = strokeStyle
    context.fillStyle = fillStyle
    context.stroke(path)
    context.fill(path)
  }
  /**
   * Colours of a region: those of its category, or its own colours for
   * regions from older files.
   */
  const styleOf = (object) => {
    const category = categoryOf(object, categories)
    return category
      ? { ...apparanceFor(category), lineWidth: object.lineWidth }
      : { strokeStyle: object.apparance.strokeStyle, fillStyle: object.apparance.fillStyle, lineWidth: object.lineWidth }
  }
  /**
   * Number badge at the top-left corner of a region (constant screen size).
   */
  const drawBadge = (context, geometry, number, color) => {
    const xs = geometry.type === 'rect' ? [geometry.x, geometry.x + geometry.width] : geometry.points.map(p => p.x)
    const ys = geometry.type === 'rect' ? [geometry.y, geometry.y + geometry.height] : geometry.points.map(p => p.y)
    const text = String(number)
    const height = 16 / scale
    const padding = 4 / scale
    context.save()
    context.font = `600 ${11 / scale}px sans-serif`
    const width = Math.max(context.measureText(text).width + 2 * padding, height)
    const x = Math.min(...xs)
    const top = Math.min(...ys)
    const y = top - height >= 0 ? top - height : top
    context.fillStyle = color
    context.fillRect(x, y, width, height)
    context.fillStyle = '#fff'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(text, x + width / 2, y + height / 2 + 0.5 / scale)
    context.restore()
  }
  const redrawShapes = () => {
    if (!storageLayer.current || !drawingLayer.current) return
    const drag = shapeDrag.current
    const context = storageLayer.current.getContext('2d')
    context.clearRect(0, 0, storageLayer.current.width, storageLayer.current.height)
    objects.forEach((object, index) => {
      const style = styleOf(object)
      if (drag && drag.id === object.id) return
      const geometry = geometryOf(object)
      if (currentAction.toolName === 'erasing' && object.id === hoveredId) {
        // About to be erased.
        drawShape(context, geometry, { ...temporaryObjectApparance, lineWidth: object.lineWidth })
      } else if (currentAction.toolName === 'cursor' && [hoveredId, selectedId].includes(object.id)) {
        // Hovered or selected: same colours, thicker outline.
        drawShape(context, geometry, { ...style, lineWidth: Math.max(object.lineWidth * 2, 4 / scale) })
      } else {
        drawShape(context, geometry, style)
      }
      drawBadge(context, geometry, index + 1, style.strokeStyle)
    })

    if (currentAction.toolName !== 'cursor') return
    const drawContext = drawingLayer.current.getContext('2d')
    drawContext.clearRect(0, 0, drawingLayer.current.width, drawingLayer.current.height)
    const selected = objects.find(object => object.id === selectedId)
    if (!selected) return
    const geometry = drag && drag.id === selectedId ? drag.geometry : geometryOf(selected)
    if (drag && drag.id === selectedId) {
      const style = styleOf(selected)
      drawShape(drawContext, geometry, { ...style, lineWidth: Math.max(selected.lineWidth * 2, 4 / scale) })
      drawBadge(drawContext, geometry, objects.indexOf(selected) + 1, style.strokeStyle)
    }
    const size = HANDLE_SIZE_PX / scale
    drawContext.lineWidth = 2 / scale
    drawContext.strokeStyle = styleOf(selected).strokeStyle
    drawContext.fillStyle = 'rgb(255, 255, 255)'
    handlesOf(geometry).forEach(({ handle, x, y }) => {
      drawContext.beginPath()
      if (handle === 'vertex') {
        drawContext.arc(x, y, size / 2, 0, 2 * Math.PI)
      } else {
        drawContext.rect(x - size / 2, y - size / 2, size, size)
      }
      drawContext.fill()
      drawContext.stroke()
    })
  }
  useEffect(redrawShapes)

  // Draw polygon shape after tool change.
  useEffect(() => {
    if (currentAction.toolName !== 'pathDrawing') {
      toolCallbacks.current.drawPolygonShape()
    }
  }, [currentAction.toolName, toolCallbacks])

  /**
   * Register an effect that will be triggered each time user adds a new point
   * to the canvas.
   */
  /**
   * Draw the polygon being drawn: its points, the lines between them and a
   * line from the last point to the pointer.
   * @param {{x:number,y:number}|null} cursor - pointer position (same units as points)
   */
  const drawPolygonDraft = (cursor = polygonCursor.current) => {
    // The drawing layer is shared with other tools (selection handles,
    // temporary rectangle): only touch it while drawing a polygon.
    if (!drawingLayer.current || currentAction.toolName !== 'pathDrawing') return
    const context = drawingLayer.current.getContext('2d')
    context.clearRect(0, 0, drawingLayer.current.width, drawingLayer.current.height)
    if (!points.length) return
    const line = cursor ? [...points, cursor] : points
    context.save()
    context.beginPath()
    line.forEach(({ x, y }, index) => (index ? context.lineTo(x / scale, y / scale) : context.moveTo(x / scale, y / scale)))
    if (line.length > 2) {
      // Closing edge, so the shape is visible while drawing.
      context.lineTo(points[0].x / scale, points[0].y / scale)
      context.fillStyle = temporaryObjectApparance.fillStyle
      context.globalAlpha = 0.5
      context.fill()
      context.globalAlpha = 1
    }
    context.lineWidth = 2 / scale
    context.setLineDash([6 / scale, 4 / scale])
    context.strokeStyle = temporaryObjectApparance.strokeStyle
    context.stroke()
    context.restore()
    points.forEach(point => {
      Polygon.drawPoint(context, {
        x: point.x,
        y: point.y,
        radius: 4,
        ...temporaryObjectApparance
      }, scale)
    })
  }
  useEffect(() => {
    if (!points.length) polygonCursor.current = null
    drawPolygonDraft()
  })


  /**
   * Draws a temporary box on the canvas.
   * @param {Object} event - The event that triggered the drawing.
  */
  const drawTemporaryRectangle = ({ buttons, clientY, clientX }) => {
    if (buttons === 1 && !isDragging) {
      const bounding = drawingLayer.current.getBoundingClientRect()
      const context = drawingLayer.current.getContext('2d')
      context.clearRect(0, 0, drawingLayer.current.width, drawingLayer.current.height)
      Rectangle.drawTemporary(context, {
        x: rectCoords.x,
        y: rectCoords.y,
        width: clientX - bounding.left - rectCoords.x,
        height: clientY - bounding.top - rectCoords.y,
        ...temporaryObjectApparance
      }, scale)
    }
  }

  /**
   * Draw a rectangle on the canvas.
   * @param {Object} event - The event that triggered the drawing.
  */
  const drawRectangle = ({ clientX, clientY }) => {
    if (isDrawing) {
      const rectangle = backgroundLayer.current.getBoundingClientRect()
      const width = clientX - rectangle.left - rectCoords.x
      const height = clientY - rectangle.top - rectCoords.y
      const realX = width > 0 ? rectCoords.x : rectCoords.x + width
      const realY = height > 0 ? rectCoords.y : rectCoords.y + height
      const realW = width > 0 ? width : rectCoords.x - realX
      const realH = height > 0 ? height : rectCoords.y - realY

      const box = new Rectangle({ x: realX, y: realY, width: realW, height: realH }, scale, objectApparance)
      setObjects(state => [...state, box])

      const drawContext = drawingLayer.current.getContext('2d')
      drawContext.clearRect(0, 0, drawingLayer.current.width, drawingLayer.current.height)

      setRectCoords(() => ({ x: 0, y: 0, w: 0, h: 0 }))
      setIsDrawing(false)
      setCurrentAction(state => ({ ...state, toolName: 'cursor' }))
    }
  }

  /**
   * Remove object from the canvas.
   * @param {Object} object - The object to remove.
   * @returns {void}
   */
  const removeObject = (object = null) => {
    if (object) {
      setObjects(state => state.filter(obj => obj.id !== object.id))
    }
  }
  /**
   * Handle the zooming of the canvas.
   * @param {Object} event - The event that triggered the event.
   */
  const zoomCanvas = ({ ctrlKey, nativeEvent: { pageX, pageY }, buttons }) => {
    const deltaScale = ctrlKey || buttons === 2 ? -10 : 10
    if (deltaScale === -10) {
      // Set the cursor to zoom-out if the deltaScale is negative.
      canvasWrapper.current.style.cursor = 'zoom-out'
    }
    instance.current.zoom({ deltaScale: deltaScale, x: pageX, y: pageY })
  }

  /**
   * Handle moving the canvas.
   * @param {Object} event - The event that triggered the event.
   */
  const panCanvas = ({ target, movementX, movementY, buttons }) => {
    if (buttons === 1 && imageEditor.current.contains(target) && !isDragging) {
      instance.current.panBy({ originX: movementX, originY: movementY })
    }
  }

  /**
   * Position of a mouse event in image pixels.
   */
  const toImagePoint = ({ clientX, clientY }) => {
    const bounds = storageLayer.current.getBoundingClientRect()
    return {
      x: (clientX - bounds.left) * storageLayer.current.width / bounds.width,
      y: (clientY - bounds.top) * storageLayer.current.height / bounds.height
    }
  }

  /**
   * Find what is under the pointer: a handle of the selected shape first,
   * then the topmost shape.
   */
  const hitTest = (point) => {
    const selected = objects.find(object => object.id === selectedId)
    if (selected && currentAction.toolName === 'cursor') {
      const grip = handleAt(geometryOf(selected), point, HANDLE_HIT_PX / scale)
      if (grip) return { object: selected, grip }
    }
    const context = storageLayer.current.getContext('2d')
    for (let index = objects.length - 1; index >= 0; index--) {
      if (context.isPointInPath(pathOf(geometryOf(objects[index])), point.x, point.y)) {
        return { object: objects[index], grip: { handle: 'move' } }
      }
    }
    return null
  }

  /**
   * Handle the mouse down event on the storage layer: select, start moving
   * or resizing (move tool) or erase (eraser tool).
   * @param {Object} event - The event that triggered the event.
   */
  const handleOnMouseDownOnStorageLayer = (e) => {
    if (e.button !== 0) return
    const point = toImagePoint(e)
    const hit = hitTest(point)
    switch (currentAction.toolName) {
      case 'erasing':
        if (hit) {
          removeObject(hit.object)
          setHoveredId(null)
        }
        break
      case 'cursor':
        if (!hit) {
          setSelectedId(null)
          return
        }
        setSelectedId(hit.object.id)
        shapeDrag.current = {
          id: hit.object.id,
          grip: hit.grip,
          start: geometryOf(hit.object),
          startPoint: point,
          geometry: geometryOf(hit.object),
          moved: false
        }
        e.preventDefault()
        break
      default:
        // Do nothing
    }
  }

  /**
   * Handle the mouse move event on the storage layer: highlight the shape
   * under the pointer and show a matching cursor.
   * @param {Object} event - The event that triggered the event.
   */
  const handleOnMouseMoveOnStorageLayer = (e) => {
    if (shapeDrag.current || !['cursor', 'erasing'].includes(currentAction.toolName)) return
    const hit = hitTest(toImagePoint(e))
    const id = hit ? hit.object.id : null
    if (id !== hoveredId) setHoveredId(id)
    if (currentAction.toolName === 'erasing') {
      storageLayer.current.style.cursor = hit ? 'pointer' : 'default'
    } else {
      storageLayer.current.style.cursor = hit ? HANDLE_CURSORS[hit.grip.handle] : 'default'
    }
  }

  const handleOnMouseLeaveStorageLayer = () => {
    if (!shapeDrag.current && hoveredId) setHoveredId(null)
  }

  /**
   * While a shape is being moved or resized follow the pointer everywhere in
   * the window, and store the new shape when the button is released.
   */
  useEffect(() => {
    const onMove = (e) => {
      const drag = shapeDrag.current
      if (!drag) return
      const point = toImagePoint(e)
      drag.geometry = transformGeometry(drag.start, drag.grip, point.x - drag.startPoint.x, point.y - drag.startPoint.y, MIN_SIZE_PX / scale)
      drag.moved = true
      storageLayer.current.style.cursor = drag.grip.handle === 'vertex' ? 'grabbing' : HANDLE_CURSORS[drag.grip.handle]
      redrawShapes()
    }
    const onUp = () => {
      const drag = shapeDrag.current
      if (!drag) return
      shapeDrag.current = null
      if (!drag.moved) {
        redrawShapes()
        return
      }
      const original = objects.find(object => object.id === drag.id)
      if (!original) return
      const updated = withGeometry(original, drag.geometry)
      // Replace in place so the order (and the TEI zone numbers) stay the same.
      setObjects(state => state.map(object => (object.id === drag.id ? updated : object)))
      setSelectedId(updated.id)
      setHoveredId(updated.id)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  })

  /**
   * Keyboard: Delete removes the selected shape, Escape deselects it.
   */
  useEffect(() => {
    const onKeyDown = (e) => {
      if (currentAction.toolName !== 'cursor' || !selectedId) return
      if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return
      if (['Delete', 'Backspace'].includes(e.key)) {
        e.preventDefault()
        removeObject(objects.find(object => object.id === selectedId))
        setSelectedId(null)
      } else if (e.key === 'Escape') {
        setSelectedId(null)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  })

  /**
   * Leaving the move tool deselects; drop selection of removed shapes.
   */
  useEffect(() => {
    if (currentAction.toolName !== 'cursor') {
      setSelectedId(null)
      // Remove the selection handles.
      const context = drawingLayer.current && drawingLayer.current.getContext('2d')
      context && context.clearRect(0, 0, drawingLayer.current.width, drawingLayer.current.height)
    }
    if (!['cursor', 'erasing'].includes(currentAction.toolName)) setHoveredId(null)
  }, [currentAction.toolName])
  useEffect(() => {
    if (selectedId && !objects.some(object => object.id === selectedId)) setSelectedId(null)
  }, [objects, selectedId])

  /**
   * Handle the mouse down event on the canvas wrapper.
   * @param {Object} event - The event that triggered the event.
   */
  const handleOnMouseDownOnCanvasWrapper = (e) => {
    switch (currentAction.toolName) {
      case 'zoom':
        zoomCanvas(e)
        break
      case 'hand':
        canvasWrapper.current.style.cursor = 'grabbing'
        break
      default:
        // do nothing
    }
  }

  /**
   * Handle the mouse move event on the canvas wrapper.
   * @param {Object} event - The event that triggered the movement.
  */
  const handleOnMouseMoveOnCanvasWrapper = (e) => {
    switch (currentAction.toolName) {
      case 'hand':
        panCanvas(e)
        break
      default:
        // Do nothing.
    }
  }

  /**
   * Handle the mouse up event on the canvas wrapper.
   * @param {Object} event - The event that triggered the event.
   */
  const handleOnMouseUpOnCanvasWrapper = (e) => {
    switch (currentAction.toolName) {
      case 'zoom':
        canvasWrapper.current.style.cursor = 'zoom-in'
        break
      case 'hand':
        canvasWrapper.current.style.cursor = 'grab'
        break
      default:
        // do nothing
    }
  }

  /**
 * Handle on mouse down events on the drawing layer. This should be used as
 * a crossroad to redirect to other actions.
 * @param {Object} event - The event that triggered the drawing.
 */
  const handleOnMouseDownOnDrawingLayer = (e) => {
    const bounding = drawingLayer.current.getBoundingClientRect()
    switch (currentAction.toolName) {
      case 'rectangleDrawing':
        setRectCoords(state => ({ ...state, x: e.clientX - bounding.left, y: e.clientY - bounding.top }))
        setIsDrawing(true)
        break
      case 'pathDrawing':
        setPoints(state => [...state, { x: e.clientX - bounding.left, y: e.clientY - bounding.top }])
        break
      default:
        // Do nothing
    }
  }

  /**
   * Double-click finishes the polygon being drawn (the double-clicked point
   * is its last point). With fewer than three points it only removes the
   * duplicated point and drawing goes on.
   */
  const handleOnDoubleClickOnDrawingLayer = () => {
    if (currentAction.toolName !== 'pathDrawing') return
    const cleaned = removeDuplicatePoints(points, DUPLICATE_DISTANCE_PX)
    if (cleaned.length > 2) {
      toolCallbacks.current.drawPolygonShape()
    } else if (cleaned.length !== points.length) {
      setPoints(cleaned)
    }
  }

  /**
   * Handle on mouse move events on the drawing layer. This should be used as
   * a crossroad to redirect to other actions.
   * @param {Object} event - The event that triggered the drawing.
   */
  const handleOnMouseMoveOnDrawingLayer = (e) => {
    switch (currentAction.toolName) {
      case 'rectangleDrawing':
        drawTemporaryRectangle(e)
        break
      case 'pathDrawing':
        if (points.length) {
          const bounding = drawingLayer.current.getBoundingClientRect()
          polygonCursor.current = { x: e.clientX - bounding.left, y: e.clientY - bounding.top }
          drawPolygonDraft()
        }
        break
      default:
        // Do nothing
    }
  }

  /**
   * Handle on mouse up events on the drawing layer. This should be used as
   * a crossroad to redirect to other actions.
   * @param {Object} event - The event that triggered the drawing.
   */
  const handleOnMouseUpOnDrawingLayer = (e) => {
    switch (currentAction.toolName) {
      case 'rectangleDrawing':
        drawRectangle(e)
        break
      default:
        // do nothing
    }
  }

  /**
   * Screen box of the selected region, for the region toolbar.
   */
  const selectedObject = currentAction.toolName === 'cursor' ? objects.find(object => object.id === selectedId) : null
  const anchor = useAnchor(() => {
    const object = objects.find(item => item.id === selectedId)
    if (!object || !storageLayer.current) return null
    const drag = shapeDrag.current
    const geometry = drag && drag.id === selectedId ? drag.geometry : geometryOf(object)
    const xs = geometry.type === 'rect' ? [geometry.x, geometry.x + geometry.width] : geometry.points.map(p => p.x)
    const ys = geometry.type === 'rect' ? [geometry.y, geometry.y + geometry.height] : geometry.points.map(p => p.y)
    const bounds = storageLayer.current.getBoundingClientRect()
    const kx = bounds.width / storageLayer.current.width
    const ky = bounds.height / storageLayer.current.height
    return {
      left: bounds.left + Math.min(...xs) * kx,
      right: bounds.left + Math.max(...xs) * kx,
      top: bounds.top + Math.min(...ys) * ky,
      bottom: bounds.top + Math.max(...ys) * ky
    }
  }, Boolean(selectedObject))
  const selectedIndex = selectedObject ? objects.indexOf(selectedObject) : -1

  return (
    <div
      id='imageEditor'
      className={`imageEditor ${backgroundSettings.fileName ? '' : 'imageEditor__ChooseFile'}`}
    >
      <div
        id='imageEditor_Canvas'
        className='imageEditor_Canvas'
        ref={canvasWrapper}
        onMouseDown={handleOnMouseDownOnCanvasWrapper}
        onMouseMove={handleOnMouseMoveOnCanvasWrapper}
        onMouseUp={handleOnMouseUpOnCanvasWrapper}
      >
        <canvas width={400} height={400} ref={backgroundLayer}>
          Background layer
        </canvas>
        <canvas
          width={400}
          height={400}
          ref={storageLayer}
          className='fixedLayer'
          onMouseMove={handleOnMouseMoveOnStorageLayer}
          onMouseDown={handleOnMouseDownOnStorageLayer}
          onMouseLeave={handleOnMouseLeaveStorageLayer}
        >
          Storage layer
        </canvas>
        <canvas
          width={400}
          height={400}
          onMouseDown={handleOnMouseDownOnDrawingLayer}
          onDoubleClick={handleOnDoubleClickOnDrawingLayer}
          onMouseUp={handleOnMouseUpOnDrawingLayer}
          onMouseMove={handleOnMouseMoveOnDrawingLayer}
          onMouseLeave={handleOnMouseUpOnDrawingLayer}
          ref={drawingLayer}
          className='fixedLayer'
        >
          Drawing layer
        </canvas>
      </div>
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
          onSave={() => saveLocalRegion({
            imageSrc: backgroundSettings.imgData,
            geometry: geometryOf(selectedObject),
            fileName: `${zoneIdBase(backgroundSettings)}--${selectedIndex + 1}`
          })}
          onDelete={() => {
            removeObject(selectedObject)
            setSelectedId(null)
          }}
        />
      )}
    </div>
  )
}

export default Canvas
