/* ============================================================
   lens-view.js: what you see through the nav lens.

   Like Apple's tab bars, the lens carries its own copy of the nav,
   drawn in the highlight colour (blue), and only shows it inside the
   lens. So as the lens slides, whatever part of a word or icon is
   under it turns blue and the rest stays white, right at the lens's
   edge.
   1. A copy of the nav's link list sits inside the lens, lined up
      with the real one every frame (it undoes the lens's own stretch
      and squash, so the copy doesn't distort with it). The lens clips
      it to its pill shape.
   2. The real links are cut away under the lens (clip-path with a
      lens-shaped hole), so only the blue copy shows there.
   3. The refraction and colour split (thin rainbow fringes that grow
      toward the rim):
      - Chrome and Edge: an SVG filter bends the copy inward near the
        rim, red, green and blue by slightly different amounts.
      - Safari and Firefox run SVG filters slowly (redrawn every frame
        on the processor), which made the lens lag. There the copy is
        slightly magnified around the lens's centre instead (like
        looking through glass) and drawn three times, once each in the
        red, green and blue parts of the accent colour, magnified by
        slightly different amounts and added back together
        (mix-blend-mode: screen). Where
        they overlap it's plain blue; toward the rim they drift apart
        into fringes. Only transforms change per frame, which is cheap.

   Used by nav-lens.js, which calls update() every frame the lens moves.
   Per-lens settings, on the .nav-lens element in the template:
     data-glass-edge      how far in from the rim the bend reaches (px)
     data-glass-bend      how far the copy shifts at the rim (px)
     data-glass-spectrum  how much more blue bends than red (0 = no split)
     data-glass-zoom      Safari/Firefox: how much the copy is magnified (1 = not at all)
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
    const canBend = Boolean(window.chrome);     // Chrome and Edge: real bend with an SVG filter
    // Safari and Firefox: the copy is magnified instead of bent (the bend
    // already does that job in Chrome, and both together smeared the icons).
    const zoom = canBend ? 1 : (parseFloat(lens.dataset.glassZoom) || 1.07);

    // The copies: same markup, but hidden from screen readers, keyboard and mouse.
    // Chrome: one, bent by the filter. Safari and Firefox: one per colour.
    const view = document.createElement('span');
    view.className = 'nav-lens-view';
    const split = canBend ? 0 : spread * 0.25;    // how much more the blue copy is magnified than the red
    const colours = (canBend || split === 0) ? [''] : ['red', 'green', 'blue'];
    const layers = colours.map(function (colour, index) {
        const copy = list.cloneNode(true);
        copy.classList.add('nav-lens-copy');
        if (colour) {
            copy.classList.add('is-' + colour);
            view.classList.add('is-split');
        }
        copy.setAttribute('aria-hidden', 'true');
        copy.inert = true;
        const copyLinks = Array.from(copy.querySelectorAll('.nav-link'));
        for (const link of copyLinks) {
            link.tabIndex = -1;
            link.removeAttribute('href');
        }
        view.appendChild(copy);
        const step = colours.length > 1 ? index - 1 : 0;      // red -1, green 0, blue +1
        return { copy: copy, links: copyLinks, zoom: zoom * (1 + step * split) };
    });
    lens.appendChild(view);

    // Chrome and Edge: the filter that bends the copy. Its map is redrawn
    // when the lens changes size.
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
    if (canBend) {
        document.body.appendChild(filterHolder);
        view.style.filter = 'url(#' + FILTER_ID + ')';
    }

    const maps = new Map();          // size -> map image, so resizing back and forth stays cheap
    let mapSize = '';

    function setFilterSize(width, height) {
        const size = width + 'x' + height;
        if (!canBend || size === mapSize) {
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

    // The list's position and size, read once and again only when the
    // layout changes (reading them every frame forces extra layout work).
    let listBox = null;
    function measureList() {
        listBox = {
            left: list.offsetLeft,
            top: list.offsetTop,
            width: list.offsetWidth,
            height: list.offsetHeight,
        };
        for (const layer of layers) {
            layer.copy.style.width = listBox.width + 'px';
            layer.copy.style.height = listBox.height + 'px';
        }
    }
    const layoutWatcher = new ResizeObserver(function () {
        listBox = null;
    });
    layoutWatcher.observe(list);
    layoutWatcher.observe(nav);

    /* lensBox: the lens before its stretch (left, top, width, height in the
       bar's coordinates) plus its current scaleX and scaleY. */
    function update(lensBox) {
        const { left, top, width, height, scaleX, scaleY } = lensBox;
        if (width <= 0 || height <= 0) {
            return;
        }
        setFilterSize(Math.round(width), Math.round(height));

        // Keep the copy's links in the same state as the real ones (.is-under, .is-active).
        for (const layer of layers) {
            for (let i = 0; i < links.length; i++) {
                if (layer.links[i] && layer.links[i].className !== links[i].className) {
                    layer.links[i].className = links[i].className;
                }
            }
        }

        if (!listBox) {
            measureList();
        }

        // Line the copy up with the real list. The lens is scaled around its
        // centre, so undo that scale around the same point, then shift by the
        // distance between the lens and the list. The magnification goes in
        // the same scale, so it's centred on the lens too.
        const shiftX = listBox.left - left;
        const shiftY = listBox.top - top;
        const origin = (width / 2) + 'px ' + (height / 2) + 'px';
        const shift = ' translate(' + shiftX.toFixed(2) + 'px, ' + shiftY.toFixed(2) + 'px)';
        for (const layer of layers) {
            layer.copy.style.transformOrigin = origin;
            layer.copy.style.transform = 'scale(' + (layer.zoom / scaleX).toFixed(5) + ', ' +
                (layer.zoom / scaleY).toFixed(5) + ')' + shift;
        }

        // Cut a lens-shaped hole in the real list, so only the copy shows there.
        const centreX = left + width / 2 - listBox.left;
        const centreY = top + height / 2 - listBox.top;
        const halfWidth = width * scaleX / 2;
        const halfHeight = height * scaleY / 2;
        const radius = Math.min(width, height) / 2;
        const radiusX = Math.min(radius * scaleX, halfWidth);
        const radiusY = Math.min(radius * scaleY, halfHeight);
        const clip = 'path(evenodd, "' + outerBox(listBox) + ' ' +
            roundedBox(centreX - halfWidth, centreY - halfHeight, centreX + halfWidth, centreY + halfHeight, radiusX, radiusY) + '")';
        if (clip !== lastClip) {
            list.style.clipPath = clip;
            lastClip = clip;
        }
    }

    return { update };
}

function outerBox(box) {
    const margin = 60;
    return 'M' + -margin + ' ' + -margin + 'H' + (box.width + margin) +
        'V' + (box.height + margin) + 'H' + -margin + 'Z';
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
