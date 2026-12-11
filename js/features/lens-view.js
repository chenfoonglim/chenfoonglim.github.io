/* ============================================================
   lens-view.js: what you see through the nav lens. Works in every
   browser (Chrome, Edge, Safari, Firefox).

   Like Apple's tab bars, the lens carries its own copy of the nav,
   drawn in the highlight colour (blue), and only shows it inside
   itself. So as the lens slides, whatever part of a word or icon is
   under it turns blue and the rest stays white, right at its edge.
   1. A copy of the nav's link list sits in a box laid exactly over
      the lens (.nav-lens-view, next to the lens rather than inside it),
      lined up with the real list every frame.
   2. The real links are cut away under the lens (clip-path with a
      lens-shaped hole), so only the blue copy shows there.
   3. The copy goes through an SVG filter (plain `filter`, which every
      browser supports): near the lens's rim it's bent inward like
      light through thick glass, and red, green and blue bend by
      slightly different amounts, so edges pick up a thin rainbow
      fringe.

   Three things make this work outside Chrome:
   - Nothing in the view is moved with transforms: the view and the
     copy are placed with left/top. Safari doesn't redraw an SVG filter
     when only a transform inside it (or on the moving lens around it)
     changes, so the copy used to drift with the lens and vanish.
   - The filtered box (.nav-lens-view) holds the copy inside a second
     box that clips it (.nav-lens-clip). Safari and Firefox measure a
     filter's area from everything the filtered box draws, including
     parts sticking out; with the whole nav sticking out past the lens,
     the bend landed in the wrong place.
   - The filter is built once. Its map (where to bend) is made of three
     pieces: the rounded left end, a stretchable middle and the rounded
     right end, so when the lens changes width (it springs to each
     word's width on desktop) only the pieces' positions change.
     Redrawing the whole map each frame made Safari and Firefox lag.

   Used by nav-lens.js, which calls update() every frame the lens moves.
   Per-lens settings, on the .nav-lens element in the template:
     data-glass-edge      how far in from the rim the bend reaches (px)
     data-glass-bend      how far the copy shifts at the rim (px)
     data-glass-spectrum  how much more blue bends than red (0 = no split)
   ============================================================ */

import { drawPillMapPieces } from './displacement-map.js';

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
    const clipBox = document.createElement('span');
    clipBox.className = 'nav-lens-clip';
    const copy = list.cloneNode(true);
    copy.classList.add('nav-lens-copy');
    copy.setAttribute('aria-hidden', 'true');
    copy.inert = true;
    const copyLinks = Array.from(copy.querySelectorAll('.nav-link'));
    for (const link of copyLinks) {
        link.tabIndex = -1;
        link.removeAttribute('href');
    }
    clipBox.appendChild(copy);
    view.appendChild(clipBox);
    lens.after(view);

    // Two copies of the filter, used in turn: when the lens changes width the
    // unused one is updated and swapped in, so no browser keeps showing a
    // cached result from the old width.
    const filterHolder = document.createElementNS(SVG_NAMESPACE, 'svg');
    filterHolder.setAttribute('width', '0');
    filterHolder.setAttribute('height', '0');
    filterHolder.setAttribute('aria-hidden', 'true');
    filterHolder.style.position = 'absolute';
    const filters = [makeFilter(FILTER_ID + '-a'), makeFilter(FILTER_ID + '-b')];
    for (const filter of filters) {
        filterHolder.appendChild(filter.element);
    }
    document.body.appendChild(filterHolder);
    let current = 0;
    let mapHeight = 0;
    let filterSize = '';

    /* width, height: the lens as drawn (stretched). baseHeight: its height
       before stretching, which the map pieces are drawn for. capWidth: how
       wide each rounded end is as drawn. */
    function setFilterSize(width, height, baseHeight, capWidth) {
        if (baseHeight !== mapHeight) {
            // New height (rare: only when the layout changes): new map pieces.
            const pieces = drawPillMapPieces(baseHeight, edgeWidth);
            for (const filter of filters) {
                filter.setMap(pieces, bendStrength, spread);
            }
            mapHeight = baseHeight;
            filterSize = '';
        }
        const size = width + ' ' + height + ' ' + capWidth;
        if (size === filterSize) {
            return;
        }
        filterSize = size;
        current = 1 - current;
        filters[current].setSize(width, height, capWidth);
        view.style.filter = 'url(#' + filters[current].element.id + ')';
    }

    let lastClip = '';

    // The list's position and size, read once and again only when the
    // layout changes (reading them every frame forces extra layout work).
    let listBox = null;
    function measureList() {
        // Exact (unrounded) position within the box the lens is placed in.
        const holder = view.offsetParent || nav;
        const holderBox = holder.getBoundingClientRect();
        const listRect = list.getBoundingClientRect();
        listBox = {
            left: listRect.left - holderBox.left - holder.clientLeft,
            top: listRect.top - holderBox.top - holder.clientTop,
            width: list.offsetWidth,
            height: list.offsetHeight,
        };
        copy.style.width = listBox.width + 'px';
        copy.style.height = listBox.height + 'px';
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

        // Keep the copy's links in the same state as the real ones (.is-under, .is-active).
        for (let i = 0; i < links.length; i++) {
            if (copyLinks[i] && copyLinks[i].className !== links[i].className) {
                copyLinks[i].className = links[i].className;
            }
        }

        if (!listBox) {
            measureList();
        }

        // The lens as drawn: scaled around its centre.
        const halfWidth = Math.round(width * scaleX) / 2;      // whole pixels, so the
        const halfHeight = Math.round(height * scaleY) / 2;    // filter's size changes less often
        const radius = Math.min(width, height) / 2;
        const radiusX = Math.min(radius * scaleX, halfWidth);
        const radiusY = Math.min(radius * scaleY, halfHeight);
        const viewLeft = left + width / 2 - halfWidth;
        const viewTop = top + height / 2 - halfHeight;

        // Lay the view over the lens, and the copy inside it over the real list.
        view.style.left = viewLeft.toFixed(2) + 'px';
        view.style.top = viewTop.toFixed(2) + 'px';
        view.style.width = (halfWidth * 2) + 'px';
        view.style.height = (halfHeight * 2) + 'px';
        view.style.borderRadius = radiusX.toFixed(2) + 'px / ' + radiusY.toFixed(2) + 'px';
        copy.style.left = (listBox.left - viewLeft).toFixed(2) + 'px';
        copy.style.top = (listBox.top - viewTop).toFixed(2) + 'px';
        setFilterSize(halfWidth * 2, halfHeight * 2, Math.round(height), Math.round(radiusX));

        // Cut a lens-shaped hole in the real list, so only the copy shows there.
        const centreX = left + width / 2 - listBox.left;
        const centreY = top + height / 2 - listBox.top;
        const clip = 'path(evenodd, "' + outerBox(listBox) + ' ' +
            roundedBox(centreX - halfWidth, centreY - halfHeight, centreX + halfWidth, centreY + halfHeight, radiusX, radiusY) + '")';
        if (clip !== lastClip) {
            list.style.clipPath = clip;
            lastClip = clip;
        }
    }

    return { update };
}

/* One lens filter: the map, put together from its three pieces, then the bend. */
function makeFilter(id) {
    const element = document.createElementNS(SVG_NAMESPACE, 'filter');
    element.id = id;
    element.setAttribute('x', '0');
    element.setAttribute('y', '0');
    element.setAttribute('filterUnits', 'userSpaceOnUse');
    element.setAttribute('primitiveUnits', 'userSpaceOnUse');
    element.setAttribute('color-interpolation-filters', 'sRGB');
    let parts = null;

    function setMap(pieces, bend, spread) {
        element.innerHTML =
            mapPiece('left', pieces.left) +
            mapPiece('middle', pieces.middle) +
            mapPiece('right', pieces.right) +
            '<feMerge result="map"><feMergeNode in="left"/><feMergeNode in="middle"/><feMergeNode in="right"/></feMerge>' +
            bendSteps(bend, spread);
        parts = {
            left: element.querySelector('[result="left"]'),
            middle: element.querySelector('[result="middle"]'),
            right: element.querySelector('[result="right"]'),
        };
    }

    /* The two ends at either side, the middle stretched between them, all
       stretched to the lens's height. */
    function setSize(width, height, capWidth) {
        element.setAttribute('width', String(width));
        element.setAttribute('height', String(height));
        if (!parts) {
            return;
        }
        const capSize = Math.min(capWidth, width / 2);
        for (const part of [parts.left, parts.middle, parts.right]) {
            part.setAttribute('height', String(height));
        }
        parts.left.setAttribute('width', String(capSize));
        parts.middle.setAttribute('x', String(capSize));
        parts.middle.setAttribute('width', String(Math.max(width - capSize * 2, 0.01)));
        parts.right.setAttribute('x', String(width - capSize));
        parts.right.setAttribute('width', String(capSize));
    }

    return { element: element, setMap: setMap, setSize: setSize };
}

/* One piece of the map. setSize() moves and sizes it. */
function mapPiece(name, image) {
    return '<feImage href="' + image + '" x="0" y="0" width="1" height="1"' +
        ' preserveAspectRatio="none" result="' + name + '"/>';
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

/* The bend. Without a colour split it's one step. With one, the copy is bent
   three times (red least, blue most); each bent copy keeps one colour at full
   strength, the three are added back together, and the result takes the
   combined outline of all three, so the fringes stay bright instead of
   fading at the edges. */
function bendSteps(bend, spread) {
    if (!(spread > 0)) {
        return bendStep(bend, 'bent').replace(' result="bent"', '');
    }
    const keepColour = {
        red: '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0 1',
        green: '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 0 1',
        blue: '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 0 1',
    };
    return bendStep(bend * (1 - spread), 'redBent') +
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
