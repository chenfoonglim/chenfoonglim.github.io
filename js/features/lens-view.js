/* ============================================================
   lens-view.js: what you see through the nav lens. Works in every
   browser (Chrome, Edge, Safari, Firefox).

   Safari and Firefox can't bend what's behind an element (no SVG
   filters in backdrop-filter), so instead of looking through the
   glass at the real links, the lens carries its own copy of them:
   1. A copy of the nav's link list sits inside the lens, lined up
      exactly with the real one every frame (it undoes the lens's own
      stretch and squash, so the copy doesn't distort with it).
   2. The real links are cut away under the lens (clip-path with a
      lens-shaped hole), so only the copy shows there.
   3. The copy goes through an SVG filter on itself (plain `filter`,
      which every browser supports): near the lens's rim it's bent
      inward like light through thick glass, and red, green and blue
      bend by slightly different amounts, so edges pick up a thin
      rainbow fringe.

   Used by nav-lens.js, which calls update() every frame the lens moves.
   Per-lens settings, on the .nav-lens element in the template:
     data-glass-edge      how far in from the rim the bend reaches (px)
     data-glass-bend      how far the copy shifts at the rim (px)
     data-glass-spectrum  how much more blue bends than red (0 = no split)
   ============================================================ */

import { drawDisplacementMap } from './glass-map.js';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const FILTER_ID = 'nav-lens-bend';

export function createLensView(nav, lens, links) {
    const list = nav.querySelector('.site-nav-list');
    if (!list) {
        return { update: function () {} };
    }

    const edgeWidth = parseFloat(lens.dataset.glassEdge) || 15;
    const bendStrength = parseFloat(lens.dataset.glassBend) || edgeWidth * 1.2;
    const spread = lens.dataset.glassSpectrum !== undefined ? parseFloat(lens.dataset.glassSpectrum) : 0.12;

    // The copy: same markup, but hidden from screen readers, keyboard and mouse.
    const view = document.createElement('span');
    view.className = 'nav-lens-view';
    const copy = list.cloneNode(true);
    copy.classList.add('nav-lens-copy');
    copy.setAttribute('aria-hidden', 'true');
    copy.inert = true;
    const copyLinks = Array.from(copy.querySelectorAll('.nav-link'));
    for (const link of copyLinks) {
        link.tabIndex = -1;
        link.removeAttribute('href');
    }
    view.appendChild(copy);
    lens.appendChild(view);

    // The filter that bends the copy. Its map is redrawn when the lens changes size.
    const filterHolder = document.createElementNS(SVG_NAMESPACE, 'svg');
    filterHolder.setAttribute('width', '0');
    filterHolder.setAttribute('height', '0');
    filterHolder.setAttribute('aria-hidden', 'true');
    filterHolder.style.position = 'absolute';
    const filter = document.createElementNS(SVG_NAMESPACE, 'filter');
    filter.id = FILTER_ID;
    filter.setAttribute('x', '0');
    filter.setAttribute('y', '0');
    filter.setAttribute('filterUnits', 'userSpaceOnUse');
    filter.setAttribute('primitiveUnits', 'userSpaceOnUse');
    filter.setAttribute('color-interpolation-filters', 'sRGB');
    filterHolder.appendChild(filter);
    document.body.appendChild(filterHolder);
    view.style.filter = 'url(#' + FILTER_ID + ')';

    const maps = new Map();          // size -> map image, so resizing back and forth stays cheap
    let mapSize = '';

    function setFilterSize(width, height) {
        const size = width + 'x' + height;
        if (size === mapSize) {
            return;
        }
        mapSize = size;
        if (!maps.has(size)) {
            const radius = Math.min(width, height) / 2;           // the lens is a pill
            maps.set(size, drawDisplacementMap(width, height, radius, Math.min(edgeWidth, radius)));
        }
        filter.setAttribute('width', String(width));
        filter.setAttribute('height', String(height));
        filter.innerHTML = buildFilterSteps(maps.get(size), width, height, bendStrength, spread);
    }

    let lastClip = '';

    /* lensBox: the lens before its stretch (left, top, width, height in the
       bar's coordinates) plus its current scaleX and scaleY. */
    function update(lensBox) {
        const { left, top, width, height, scaleX, scaleY } = lensBox;
        if (width <= 0 || height <= 0) {
            return;
        }
        setFilterSize(Math.round(width), Math.round(height));

        // Keep the copy's links in the same state as the real ones (.is-under, .is-active).
        for (let i = 0; i < links.length; i++) {
            if (copyLinks[i] && copyLinks[i].className !== links[i].className) {
                copyLinks[i].className = links[i].className;
            }
        }

        // Line the copy up with the real list. The lens is scaled around its
        // centre, so undo that scale around the same point, then shift by the
        // distance between the lens and the list.
        const shiftX = list.offsetLeft - left;
        const shiftY = list.offsetTop - top;
        copy.style.width = list.offsetWidth + 'px';
        copy.style.height = list.offsetHeight + 'px';
        copy.style.transformOrigin = (width / 2) + 'px ' + (height / 2) + 'px';
        copy.style.transform = 'scale(' + (1 / scaleX).toFixed(5) + ', ' + (1 / scaleY).toFixed(5) + ') ' +
            'translate(' + shiftX.toFixed(2) + 'px, ' + shiftY.toFixed(2) + 'px)';

        // Cut a lens-shaped hole in the real list, so only the copy shows there.
        const centreX = left + width / 2 - list.offsetLeft;
        const centreY = top + height / 2 - list.offsetTop;
        const halfWidth = width * scaleX / 2;
        const halfHeight = height * scaleY / 2;
        const radius = Math.min(width, height) / 2;
        const radiusX = Math.min(radius * scaleX, halfWidth);
        const radiusY = Math.min(radius * scaleY, halfHeight);
        const clip = 'path(evenodd, "' + outerBox(list) + ' ' +
            roundedBox(centreX - halfWidth, centreY - halfHeight, centreX + halfWidth, centreY + halfHeight, radiusX, radiusY) + '")';
        if (clip !== lastClip) {
            list.style.clipPath = clip;
            lastClip = clip;
        }
    }

    return { update };
}

function outerBox(element) {
    const margin = 60;
    return 'M' + -margin + ' ' + -margin + 'H' + (element.offsetWidth + margin) +
        'V' + (element.offsetHeight + margin) + 'H' + -margin + 'Z';
}

function roundedBox(left, top, right, bottom, radiusX, radiusY) {
    const n = function (value) {
        return value.toFixed(2);
    };
    const arc = 'A' + n(radiusX) + ' ' + n(radiusY) + ' 0 0 1 ';
    return 'M' + n(left + radiusX) + ' ' + n(top) +
        'H' + n(right - radiusX) + arc + n(right) + ' ' + n(top + radiusY) +
        'V' + n(bottom - radiusY) + arc + n(right - radiusX) + ' ' + n(bottom) +
        'H' + n(left + radiusX) + arc + n(left) + ' ' + n(bottom - radiusY) +
        'V' + n(top + radiusY) + arc + n(left + radiusX) + ' ' + n(top) + 'Z';
}

/* The filter steps. Without a colour split it's one bend. With one, the copy
   is bent three times (red least, blue most); each bent copy keeps one colour
   at full strength, the three are added back together, and the result takes
   the combined outline of all three, so the fringes stay bright instead of
   fading at the edges. */
function buildFilterSteps(mapImage, width, height, bend, spread) {
    const map = '<feImage href="' + mapImage + '" x="0" y="0" width="' + width + '" height="' + height +
        '" preserveAspectRatio="none" result="map"/>';
    if (!(spread > 0)) {
        return map + bendStep(bend, 'bent').replace(' result="bent"', '');
    }
    const keepColour = {
        red: '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0 1',
        green: '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 0 1',
        blue: '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 0 1',
    };
    return map +
        bendStep(bend * (1 - spread), 'redBent') +
        bendStep(bend, 'greenBent') +
        bendStep(bend * (1 + spread), 'blueBent') +
        '<feColorMatrix in="redBent" type="matrix" values="' + keepColour.red + '" result="red"/>' +
        '<feColorMatrix in="greenBent" type="matrix" values="' + keepColour.green + '" result="green"/>' +
        '<feColorMatrix in="blueBent" type="matrix" values="' + keepColour.blue + '" result="blue"/>' +
        '<feComposite in="red" in2="green" operator="arithmetic" k2="1" k3="1" result="redGreen"/>' +
        '<feComposite in="redGreen" in2="blue" operator="arithmetic" k2="1" k3="1" result="colours"/>' +
        '<feBlend in="redBent" in2="greenBent" mode="normal" result="outlineRG"/>' +
        '<feBlend in="blueBent" in2="outlineRG" mode="normal" result="outline"/>' +
        '<feComposite in="colours" in2="outline" operator="in"/>';
}

function bendStep(scale, name) {
    return '<feDisplacementMap in="SourceGraphic" in2="map" scale="' + scale.toFixed(2) +
        '" xChannelSelector="R" yChannelSelector="G" result="' + name + '"/>';
}
