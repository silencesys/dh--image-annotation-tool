# Image Annotation Tool

## 2.5.0 &#8239;&#8239;&#8239;&#8239; 🗓 2026-12-03

### New Features
* Region categories: the colour swatch at the bottom of the toolbar now chooses the category of new regions. Categories have a name, a colour and a TEI value, which is written to the zone as `@type` (the default *Region* category adds none). Add, rename, recolour and remove categories in the same menu. They are saved in project files and remembered by the browser.
* Every region shows its zone number (the same number as in its TEI `xml:id`), in its category's colour.
* Selecting a region with the move tool shows a toolbar next to it: change its category, *Save* its image or delete it.
  * Local images: the region is cut from the original image at full resolution (PNG).
  * IIIF images: the image server crops the region (JPEG). When the server doesn't allow the browser to save it (no CORS), a link opens the crop in a new tab.
  * Polygons are saved as PNG, with everything outside the polygon transparent.
  * Not available for DZI images.

### Fixes and changes
* Hovered and selected regions keep their own colour and get a thicker outline; only the eraser shows the "will be removed" colour.
* Opening a project adds its categories to yours instead of replacing them.

## 2.4.0 &#8239;&#8239;&#8239;&#8239; 🗓 2026-12-03

### New Features
* Double-clicking finishes a polygon on every kind of image; the double-clicked point is its last point.
* IIIF manifests and images from servers that do not allow cross-origin requests (no CORS headers) can now be opened: their JSON documents are loaded through a small proxy (`/api/iiif-proxy`, a Vercel function). Image tiles are still loaded directly from the image server.

### Fixes and changes
* On local images the polygon being drawn is now shown while drawing (lines between the points and to the pointer), not only after it is finished.
* The *XML TEI* and *JSON* windows can be dragged anywhere on the screen again (they were stuck horizontally); they stay below the menu bar and inside the window.
* IIIF image services that declare an `http://` id are loaded over `https://` when the app runs on https, so the tiles are not blocked as mixed content.

## 2.3.0 &#8239;&#8239;&#8239;&#8239; 🗓 2026-12-02

### New Features
* Shapes can be edited with the move tool on every kind of image (local, IIIF and DZI): click a shape to select it, drag it to move it, drag the handles to resize a rectangle or to move a polygon point. *Delete* removes the selected shape, *Escape* deselects it.
* Polygons can now be drawn on IIIF and DZI images too: click to add points, finish by clicking the first point, pressing *Enter* or clicking the polygon tool again (*Escape* cancels).
* The *XML TEI* window is open by default; the *JSON* window stacks below it (and moves up when *XML TEI* is closed).
* The copy button of the code windows is now a clearly visible *Copy* button in the window title, confirming with *Copied*.

### Fixes and changes
* Rectangles on IIIF and DZI images can be moved again, and no longer jump when another tool is selected.
* Moving a shape on a local image keeps its place in the list, so TEI zone identifiers no longer change after a move.
* Shapes on local images are no longer lost when the mouse is released outside the image while moving them.
* Fixed a React warning (`findDOMNode`) from the draggable tool windows.

## 2.2.0 &#8239;&#8239;&#8239;&#8239; 🗓 2026-12-02

### New Features
* Open IIIF Presentation API 3 manifests (Presentation API 2 manifests work too). After opening a manifest you pick the page (canvas) to annotate, and can switch pages with *File > Choose page from manifest...*.
* The *XML TEI* window now outputs a `<facsimile>` element that is valid TEI P5 (checked against `tei_all`) and can be pasted straight into a TEI file.
  * Every `<zone>` is now a closed, empty element; attribute values are escaped and `xml:id`s are always valid.
  * Local images are referenced by their file name, so they are expected in the same folder as the XML file.
  * Images from IIIF reference the full IIIF image and the canvas (`surface/@sameAs`).
  * The surface itself gets an `xml:id`, so it can be referenced from `<pb facs="#…"/>`.
* Both features are introduced on the *What's new* welcome screen.

### Fixes and changes
* Opening a remote image that fails (wrong URL, missing CORS headers) now shows an error instead of an empty canvas.
* Opening another image no longer keeps zones from the previous one (you are asked first).
* A new image is always fitted to the screen, even when it has the same size as the previous one.
* The OpenSeadragon viewer and its drawing handlers are cleaned up properly when images change.
* Pressing *Enter* in the *Open URL* dialog opens the URL you typed.
* Dependencies updated: React 18, OpenSeadragon 6, react-syntax-highlighter 16, react-draggable 4.7, web-vitals 6, Testing Library (React 16, jest-dom 6, user-event 14), react-fontawesome 0.2.
* Added unit tests for the IIIF and TEI code.

## 2.1.1 &#8239;&#8239;&#8239;&#8239; 🗓 2021-10-04

### New Features
* Show marked zones in JSON format.

### Fixes and changes
* Small images are now sharepened in the browser.

## 1.2.1 &#8239;&#8239;&#8239;&#8239; 🗓 2021-08-25
### Fixes and changes
* The color input was hidden and replaced with custom-styled element.

## 1.2.0 &#8239;&#8239;&#8239;&#8239; 🗓 2021-08-25

### New Features
* Add support for color changing

### Fixes and changes
* Double-clicking on drawn object will not trigger an error (hopefully)
* The app was divided to component/canvas and app components, so it's easier to add new exciting features


## 🏷 1.1.1 &#8239;&#8239;&#8239;&#8239; 🗓 2021-08-24

### Fixes and changes
* The code was completely refactored and cleaned up.
* When user clicks with right click when using zoom tool the image is now zoomed-out.
* Icons for polygon (previously path) tool and rectangle drawing tools were updated.
* Fixed issue where theme was not applied to the code-block editor.

## 🏷 1.1.0 &#8239;&#8239;&#8239;&#8239; 🗓 2021-08-24

### New Features
* Hand tool was added to the toolbar to allow user to move the canvas on the board.
### Changes
* The function of move tool was changed. From now on it should be used to move marked zones on the image.

## 🏷 1.0.0 &#8239;&#8239;&#8239;&#8239; 🗓 2021-08-23
First release of the Image Annotation Tool. The app contains basic set of tools.
