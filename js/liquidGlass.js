/* ============================================================
   liquidGlass.js  –  Edge refraction + moving rim light
   In Chromium, each glass surface gets an SVG displacement map so
   whatever is behind it (mostly the dot field) bends at the rim,
   like light through thick glass. Other browsers keep the frosted
   look from liquidGlass.css.
   ============================================================ */
(function () {
    var SELECTOR = '#navbar, .aboutCard, .projectCard, .contactCard, .portTab, #downloadCV, .modal-close, .lightbox-nav, .modal-card, .contact-popup-card';
    var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var solid = window.matchMedia('(prefers-reduced-transparency: reduce)').matches;

    /* ── Rim light: the bright edge turns toward the pointer ── */
    if (!reduceMotion) {
        var pending = 0;
        window.addEventListener('pointermove', function (e) {
            if (pending || e.pointerType === 'touch') return;
            pending = requestAnimationFrame(function () {
                pending = 0;
                var a = Math.atan2(e.clientY - window.innerHeight / 2, e.clientX - window.innerWidth / 2) * 180 / Math.PI + 270;
                document.documentElement.style.setProperty('--glass-light', a.toFixed(1) + 'deg');
            });
        }, { passive: true });
    }

    /* ── Refraction (Chromium only) ── */
    var isChromium = !!window.chrome && CSS.supports('backdrop-filter', 'blur(1px)');
    if (!isChromium || solid) return;

    var NS = 'http://www.w3.org/2000/svg';
    var defs = document.createElementNS(NS, 'svg');
    defs.setAttribute('width', '0');
    defs.setAttribute('height', '0');
    defs.setAttribute('aria-hidden', 'true');
    defs.style.position = 'absolute';
    document.body.appendChild(defs);

    var sizes = new WeakMap();
    var uid = 0;

    function radiusOf(el, w, h) {
        var r = getComputedStyle(el).borderTopLeftRadius;
        if (r.indexOf('%') > -1) return Math.min(w, h) * parseFloat(r) / 100;
        return Math.min(parseFloat(r) || 0, w / 2, h / 2);
    }

    /* Displacement map: neutral grey in the clear centre; near the rim each
       pixel points inward, so the backdrop is sampled from further inside. */
    function makeMap(w, h, r, bezel) {
        var k = 0.5;
        var cw = Math.max(2, Math.round(w * k)), ch = Math.max(2, Math.round(h * k));
        var rr = r * k, bz = bezel * k, hx = cw / 2, hy = ch / 2;
        var c = document.createElement('canvas');
        c.width = cw; c.height = ch;
        var g = c.getContext('2d');
        var img = g.createImageData(cw, ch), d = img.data;
        for (var y = 0; y < ch; y++) {
            for (var x = 0; x < cw; x++) {
                var px = x + 0.5 - hx, py = y + 0.5 - hy;
                var qx = Math.abs(px) - (hx - rr), qy = Math.abs(py) - (hy - rr);
                var dist = -(Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rr);
                var dx = 0, dy = 0;
                if (dist >= 0 && dist < bz) {
                    var nx, ny;
                    if (qx > 0 && qy > 0) { var L = Math.hypot(qx, qy) || 1; nx = qx / L; ny = qy / L; }
                    else if (qx > qy) { nx = 1; ny = 0; } else { nx = 0; ny = 1; }
                    nx *= (px < 0 ? -1 : 1); ny *= (py < 0 ? -1 : 1);
                    var t = 1 - dist / bz, m = t * t * (3 - 2 * t);
                    dx = -nx * m; dy = -ny * m;
                }
                var i = (y * cw + x) * 4;
                d[i] = 128 + dx * 127; d[i + 1] = 128 + dy * 127; d[i + 2] = 128; d[i + 3] = 255;
            }
        }
        g.putImageData(img, 0, 0);
        return c.toDataURL();
    }

    function apply(el) {
        var w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
        if (!w || !h) return;
        var key = w + 'x' + h;
        if (sizes.get(el) === key) return;
        sizes.set(el, key);

        if (!el.dataset.glassId) el.dataset.glassId = 'glass' + (uid++);
        var id = el.dataset.glassId;
        var r = radiusOf(el, w, h);
        var bezel = Math.min(r * 0.9 + 6, Math.min(w, h) / 2.2, 36);
        var scale = Math.min(60, Math.max(18, bezel * 1.5));

        var f = document.getElementById(id);
        if (!f) { f = document.createElementNS(NS, 'filter'); f.id = id; defs.appendChild(f); }
        f.setAttribute('x', '0'); f.setAttribute('y', '0');
        f.setAttribute('width', w); f.setAttribute('height', h);
        f.setAttribute('filterUnits', 'userSpaceOnUse');
        f.setAttribute('color-interpolation-filters', 'sRGB');
        f.innerHTML =
            '<feImage href="' + makeMap(w, h, r, bezel) + '" x="0" y="0" width="' + w + '" height="' + h + '" preserveAspectRatio="none" result="map"/>' +
            '<feDisplacementMap in="SourceGraphic" in2="map" scale="' + scale + '" xChannelSelector="R" yChannelSelector="G"/>';

        /* keep whatever blur/saturate the stylesheet gives this element, add the bend in front */
        el.style.backdropFilter = '';
        var base = getComputedStyle(el).backdropFilter;
        el.style.backdropFilter = 'url(#' + id + ') ' + (base && base !== 'none' ? base : 'blur(14px)');
    }

    /* ResizeObserver also fires when a hidden tab or the modal becomes visible */
    var ro = new ResizeObserver(function (entries) {
        entries.forEach(function (en) { apply(en.target); });
    });

    function observeAll() {
        document.querySelectorAll(SELECTOR).forEach(function (el) {
            if (!el.dataset.glassObserved) { el.dataset.glassObserved = '1'; ro.observe(el); }
        });
    }

    observeAll();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () {
        document.querySelectorAll(SELECTOR).forEach(function (el) { sizes.delete(el); apply(el); });
    });
})();
