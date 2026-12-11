/* ============================================================
   glass-refraction.js: makes glass panels bend what's behind them
   at their rounded edges, like light through thick glass.

   Works in Chromium browsers (Chrome, Edge, Arc, Opera); other
   browsers keep the normal frosted look. Visitors who ask their
   system for less transparency don't get it either.

   Started from js/main.js:  initGlassRefraction('.panel')
   To switch it off, delete that line.

   How it works:
   1. For each element, draw a "displacement map": a small image
      that is plain grey in the middle and shaded near the rounded
      edges. The shading says "sample the background from a bit
      further inside" for each pixel.
   2. Put that map in an SVG filter (feImage + feDisplacementMap).
      Like a prism, the bend splits the light: red, green and blue
      are each shifted by a slightly different amount (blue most),
      then added back together, so colour fringes show only where
      the edges bend.
   3. Add the filter to the element's backdrop-filter, after its
      existing blur: bending the already-frosted background keeps the
      colour fringes crisp (bent first, the blur would wash them out).
   A ResizeObserver redraws the map whenever an element's size
   changes, including when it first becomes visible.
   ============================================================ */

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const MAP_RESOLUTION = 0.5;       // draw the map at half size; it's stretched to fit
const MAX_EDGE_WIDTH = 36;        // how far in from the edge the bending reaches (px)
const SPECTRUM_SPREAD = 0.4;      // how much more blue bends than green, and red less (share of the bend).
                                  // Frosted panels need a bigger split than the clear nav lens (0.2, set
                                  // in the template) to show at all; theirs still looks softer.
                                  // An element can set its own with data-glass-spectrum="0.3"; 0 turns it off.

// Keeps one colour channel (and the alpha) of an image.
const ONLY_RED = '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0';
const ONLY_GREEN = '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0';
const ONLY_BLUE = '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0';

export function initGlassRefraction(selector) {
    const supportsSvgBackdrop = Boolean(window.chrome) && CSS.supports('backdrop-filter', 'blur(1px)');
    const prefersSolid = window.matchMedia('(prefers-reduced-transparency: reduce)').matches;
    if (!supportsSvgBackdrop || prefersSolid) {
        return;
    }

    // A hidden <svg> that holds one <filter> per element.
    const filterHolder = document.createElementNS(SVG_NAMESPACE, 'svg');
    filterHolder.setAttribute('width', '0');
    filterHolder.setAttribute('height', '0');
    filterHolder.setAttribute('aria-hidden', 'true');
    filterHolder.style.position = 'absolute';
    document.body.appendChild(filterHolder);

    const lastSize = new WeakMap();
    let nextFilterNumber = 0;

    function applyToElement(element) {
        const width = Math.round(element.offsetWidth);
        const height = Math.round(element.offsetHeight);
        if (width === 0 || height === 0) {
            return;     // hidden right now; the ResizeObserver will call again when it shows
        }

        const sizeKey = width + 'x' + height;
        if (lastSize.get(element) === sizeKey) {
            return;     // nothing changed
        }
        lastSize.set(element, sizeKey);

        if (!element.dataset.glassFilterId) {
            element.dataset.glassFilterId = 'glass-filter-' + nextFilterNumber;
            nextFilterNumber += 1;
        }
        const filterId = element.dataset.glassFilterId;

        const cornerRadius = readCornerRadius(element, width, height);
        let edgeWidth = Math.min(cornerRadius * 0.9 + 6, Math.min(width, height) / 2.2, MAX_EDGE_WIDTH);
        let bendStrength = Math.min(60, Math.max(18, edgeWidth * 1.5));
        // Small elements can ask for a thinner band (data-glass-edge, pixels) and
        // a gentler bend (data-glass-bend, how far the background shifts, pixels).
        if (element.dataset.glassEdge) {
            edgeWidth = Math.min(edgeWidth, parseFloat(element.dataset.glassEdge));
            bendStrength = element.dataset.glassBend ? parseFloat(element.dataset.glassBend) : edgeWidth * 1.2;
        }
        const mapImage = drawDisplacementMap(width, height, cornerRadius, edgeWidth);

        let filter = document.getElementById(filterId);
        if (!filter) {
            filter = document.createElementNS(SVG_NAMESPACE, 'filter');
            filter.id = filterId;
            filterHolder.appendChild(filter);
        }
        filter.setAttribute('x', '0');
        filter.setAttribute('y', '0');
        filter.setAttribute('width', String(width));
        filter.setAttribute('height', String(height));
        filter.setAttribute('filterUnits', 'userSpaceOnUse');
        filter.setAttribute('color-interpolation-filters', 'sRGB');
        const spread = element.dataset.glassSpectrum !== undefined ? parseFloat(element.dataset.glassSpectrum) : SPECTRUM_SPREAD;
        const mapStep = '<feImage href="' + mapImage + '" x="0" y="0" width="' + width + '" height="' + height + '" preserveAspectRatio="none" result="map"/>';
        if (spread > 0) {
            filter.innerHTML = mapStep +
                bendOneColour(bendStrength * (1 - spread), ONLY_RED, 'red') +
                bendOneColour(bendStrength, ONLY_GREEN, 'green') +
                bendOneColour(bendStrength * (1 + spread), ONLY_BLUE, 'blue') +
                '<feComposite in="red" in2="green" operator="arithmetic" k2="1" k3="1" result="redGreen"/>' +
                '<feComposite in="redGreen" in2="blue" operator="arithmetic" k2="1" k3="1"/>';
        } else {
            filter.innerHTML = mapStep +
                '<feDisplacementMap in="SourceGraphic" in2="map" scale="' + bendStrength + '" xChannelSelector="R" yChannelSelector="G"/>';
        }

        // Keep the element's own blur from the CSS and bend after it.
        element.style.backdropFilter = '';
        const existingFilter = getComputedStyle(element).backdropFilter;
        const blur = existingFilter && existingFilter !== 'none' ? existingFilter : 'blur(14px)';
        element.style.backdropFilter = blur + ' url(#' + filterId + ')';
    }

    const resizeObserver = new ResizeObserver(function (entries) {
        for (const entry of entries) {
            applyToElement(entry.target);
        }
    });

    for (const element of document.querySelectorAll(selector)) {
        resizeObserver.observe(element);
    }
}

/* Filter steps that bend the background by `scale` and keep one colour of it. */
function bendOneColour(scale, colourMatrix, name) {
    return '<feDisplacementMap in="SourceGraphic" in2="map" scale="' + scale.toFixed(2) + '" xChannelSelector="R" yChannelSelector="G" result="' + name + 'Bent"/>' +
        '<feColorMatrix in="' + name + 'Bent" type="matrix" values="' + colourMatrix + '" result="' + name + '"/>';
}

function readCornerRadius(element, width, height) {
    const radius = getComputedStyle(element).borderTopLeftRadius;
    if (radius.endsWith('%')) {
        return Math.min(width, height) * parseFloat(radius) / 100;
    }
    return Math.min(parseFloat(radius) || 0, width / 2, height / 2);
}

/* Draws the displacement map and returns it as a data: URL.
   Red = sideways shift, green = up/down shift, 128 = no shift. */
function drawDisplacementMap(width, height, cornerRadius, edgeWidth) {
    const mapWidth = Math.max(2, Math.round(width * MAP_RESOLUTION));
    const mapHeight = Math.max(2, Math.round(height * MAP_RESOLUTION));
    const radius = cornerRadius * MAP_RESOLUTION;
    const edge = edgeWidth * MAP_RESOLUTION;
    const halfWidth = mapWidth / 2;
    const halfHeight = mapHeight / 2;

    const canvas = document.createElement('canvas');
    canvas.width = mapWidth;
    canvas.height = mapHeight;
    const context = canvas.getContext('2d');
    const image = context.createImageData(mapWidth, mapHeight);
    const pixels = image.data;

    for (let y = 0; y < mapHeight; y++) {
        for (let x = 0; x < mapWidth; x++) {
            // Position relative to the centre.
            const fromCentreX = x + 0.5 - halfWidth;
            const fromCentreY = y + 0.5 - halfHeight;

            // Distance from this pixel to the rounded-rectangle edge (positive = inside).
            const cornerX = Math.abs(fromCentreX) - (halfWidth - radius);
            const cornerY = Math.abs(fromCentreY) - (halfHeight - radius);
            const outsideDistance = Math.hypot(Math.max(cornerX, 0), Math.max(cornerY, 0));
            const insideDistance = Math.min(Math.max(cornerX, cornerY), 0);
            const distanceToEdge = -(outsideDistance + insideDistance - radius);

            let shiftX = 0;
            let shiftY = 0;
            if (distanceToEdge >= 0 && distanceToEdge < edge) {
                // Direction pointing out through the nearest edge.
                let directionX;
                let directionY;
                if (cornerX > 0 && cornerY > 0) {
                    const length = Math.hypot(cornerX, cornerY) || 1;
                    directionX = cornerX / length;
                    directionY = cornerY / length;
                } else if (cornerX > cornerY) {
                    directionX = 1;
                    directionY = 0;
                } else {
                    directionX = 0;
                    directionY = 1;
                }
                if (fromCentreX < 0) directionX = -directionX;
                if (fromCentreY < 0) directionY = -directionY;

                // Strongest right at the edge, easing to nothing at the inner limit.
                const closeness = 1 - distanceToEdge / edge;
                const amount = closeness * closeness * (3 - 2 * closeness);

                // Point inward: sample the background from further inside.
                shiftX = -directionX * amount;
                shiftY = -directionY * amount;
            }

            const index = (y * mapWidth + x) * 4;
            pixels[index] = 128 + shiftX * 127;        // red: sideways
            pixels[index + 1] = 128 + shiftY * 127;    // green: up/down
            pixels[index + 2] = 128;
            pixels[index + 3] = 255;
        }
    }

    context.putImageData(image, 0, 0);
    return canvas.toDataURL();
}
