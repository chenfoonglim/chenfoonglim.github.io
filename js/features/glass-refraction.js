/* ============================================================
   glass-refraction.js: makes glass panels bend what's behind them
   at their rounded edges, like light through thick glass.

   Works in Chromium browsers (Chrome, Edge, Arc, Opera); other
   browsers keep the normal frosted look. Visitors who ask their
   system for less transparency don't get it either.

   Started from js/main.js:  initGlassRefraction('.panel')
   (The nav lens bends a copy of the links instead, which works in every
   browser: js/features/lens-view.js. Both draw their maps with glass-map.js.)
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
   3. Add the filter to the element's backdrop-filter, in front of its
      existing blur. (Bending after the blur keeps the colour fringes
      crisper, but the bend itself got too hard to see: particles pushed
      around by the mouse no longer visibly warped at the edges.)
   A ResizeObserver redraws the map whenever an element's size
   changes, including when it first becomes visible.
   ============================================================ */

import { drawDisplacementMap } from './displacement-map.js';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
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

        if (element.closest('.is-moving')) {
            return;     // growing or shrinking (card-morph.js): too slow to redraw every frame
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

        // Keep the element's own blur from the CSS and add the bend in front of it.
        element.style.backdropFilter = '';
        const existingFilter = getComputedStyle(element).backdropFilter;
        const blur = existingFilter && existingFilter !== 'none' ? existingFilter : 'blur(14px)';
        element.style.backdropFilter = 'url(#' + filterId + ') ' + blur;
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
