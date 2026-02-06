# PDF Quality Research for High DPI Displays

## Key Findings from PDF.js GitHub Issue #10509

### The Problem
- PDF.js uses canvas rendering at "device-independent" resolution
- On high DPI screens (Retina, 4K), this is lower than native device-pixel resolution
- Canvas bitmap gets upscaled, causing blurriness

### Solution Approaches

**Approach 1: Scale with devicePixelRatio (Recommended)**
```javascript
const devicePixelRatio = window.devicePixelRatio || 1;

canvas.style.width = viewport.width + 'px';
canvas.style.height = viewport.height + 'px';

canvas.width = viewport.width * devicePixelRatio;
canvas.height = viewport.height * devicePixelRatio;

const transform = [devicePixelRatio, 0, 0, devicePixelRatio, 0, 0];

const renderContext = {
  canvasContext: canvas.getContext("2d"),
  viewport: viewport,
  transform: transform
}
```

**Approach 2: Higher base scale (3.2-4x)**
```javascript
var scales = { 1: 3.2, 2: 4 },
    defaultScale = 4,
    scale = scales[window.devicePixelRatio] || defaultScale;

var viewport = page.getViewport({ scale: scale });
canvas.height = viewport.height;
canvas.width = viewport.width;

canvas.style.width = `${(viewport.width * displayWidth) / scale}px`;
canvas.style.height = `${(viewport.height * displayWidth) / scale}px`;
```

**Approach 3: Combined zoom and pixel ratio**
```javascript
const viewport = page.getViewport({
  scale: zoom * (window.devicePixelRatio || 1)
})

const canvasAttributes = {
  width: Math.ceil(viewport.width),
  height: Math.ceil(viewport.height),
  style: `
    width: ${Math.ceil(viewport.width) / (window.devicePixelRatio || 1)}px;
    height: ${Math.ceil(viewport.height) / (window.devicePixelRatio || 1)}px;
  `,
}
```

## Current Implementation
Our FormFieldMapper uses an iframe to display PDFs directly from S3 URL. This relies on the browser's built-in PDF viewer which should handle high DPI automatically.

## Recommendation
Since we're using iframe with browser's native PDF viewer (not PDF.js canvas rendering), the quality should be handled by the browser. The issue may be:
1. The container size being too small
2. CSS scaling affecting the iframe

We already increased to 1224x1584 (144 DPI equivalent). For even better quality:
- Increase to 1632x2112 (192 DPI) or 2448x3168 (288 DPI)
- The browser's PDF viewer should render crisply at any zoom level
