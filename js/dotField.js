/* ============================================================
   dotField.js  –  Interactive dot grid behind the whole page
   Dots sit dim and grey until the pointer comes near, then lift
   into the site's cyan → blue gradient (left → right, same as
   the headings). A click sends a ripple through the grid.
   ============================================================ */
(function () {
    var canvas = document.getElementById('dotField');
    if (!canvas || !canvas.getContext) return;

    var ctx = canvas.getContext('2d');
    var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var DPR = Math.min(window.devicePixelRatio || 1, 1.5);
    var W = 0, H = 0, gap = 26, dots = [];

    /* pointer is eased so the bulge trails the cursor smoothly */
    var P = { x: -9999, y: -9999, tx: -9999, ty: -9999, s: 0, ts: 0 };
    var ripples = [];
    var nextAmbient = 0;
    var raf = 0, lastDraw = 0;

    /* Colours come from CSS theme variables, falling back to the original
       cyan → blue gradient and neutral grey resting dots. */
    function themeColor(name, fallback) {
        var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
        if (!v) return fallback;
        var probe = document.createElement('canvas').getContext('2d');
        probe.fillStyle = '#000';
        probe.fillStyle = v;
        var s = probe.fillStyle;              /* normalised to #rrggbb or rgba() */
        if (s.charAt(0) === '#') return [parseInt(s.substr(1, 2), 16), parseInt(s.substr(3, 2), 16), parseInt(s.substr(5, 2), 16)];
        var m = s.match(/\d+/g);
        return m ? [+m[0], +m[1], +m[2]] : fallback;
    }
    var C0 = themeColor('--accent-1', [0, 255, 255]);
    var C1 = themeColor('--accent-2', [32, 155, 255]);
    var REST = themeColor('--dot-rest', [175, 175, 175]);
    var REST_ALPHA = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dot-alpha')) || 0.26;

    function size() {
        W = window.innerWidth;
        H = window.innerHeight;
        canvas.width = Math.round(W * DPR);
        canvas.height = Math.round(H * DPR);
        canvas.style.width = W + 'px';
        canvas.style.height = H + 'px';
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
        gap = W < 700 ? 15 : 17;
        dots = [];
        for (var y = gap / 2; y < H + gap; y += gap) {
            for (var x = gap / 2; x < W + gap; x += gap) dots.push(x, y);
        }
        wake();
    }

    function draw(now) {
        raf = 0;
        P.s += (P.ts - P.s) * 0.07;
        P.x += (P.tx - P.x) * 0.16;
        P.y += (P.ty - P.y) * 0.16;

        if (!reduceMotion && now > nextAmbient) {
            ripples.push({ x: Math.random() * W, y: Math.random() * H, t: now, soft: true });
            nextAmbient = now + 6500;
        }
        ripples = ripples.filter(function (r) { return now - r.t < (r.soft ? 2800 : 1700); });

        ctx.clearRect(0, 0, W, H);
        var R2 = 2 * 120 * 120;

        for (var i = 0; i < dots.length; i += 2) {
            var bx = dots[i], by = dots[i + 1];
            var ox = 0, oy = 0, lift = 0, dx, dy, d;

            if (P.s > 0.01) {
                dx = bx - P.x; dy = by - P.y;
                var f = Math.exp(-(dx * dx + dy * dy) / R2) * P.s;
                if (f > 0.003) {
                    d = Math.sqrt(dx * dx + dy * dy) || 1;
                    ox += dx / d * f * 11; oy += dy / d * f * 11;
                    lift = f;
                }
            }
            for (var k = 0; k < ripples.length; k++) {
                var r = ripples[k];
                var age = (now - r.t) / (r.soft ? 2800 : 1700);
                dx = bx - r.x; dy = by - r.y;
                d = Math.sqrt(dx * dx + dy * dy) || 1;
                var front = age * (r.soft ? 560 : 720);
                var band = Math.exp(-((d - front) * (d - front)) / 800) * (1 - age) * (r.soft ? 0.45 : 1);
                if (band > 0.003) { ox += dx / d * band * 6; oy += dy / d * band * 6; lift += band; }
            }

            if (lift > 1) lift = 1;
            var t = bx / W;
            var cr = C0[0] + (C1[0] - C0[0]) * t, cg = C0[1] + (C1[1] - C0[1]) * t, cb = C0[2] + (C1[2] - C0[2]) * t;
            /* resting dots are neutral grey; lifted dots take the brand colour */
            var red = REST[0] + (cr - REST[0]) * lift, green = REST[1] + (cg - REST[1]) * lift, blue = REST[2] + (cb - REST[2]) * lift;
            ctx.fillStyle = 'rgba(' + (red | 0) + ',' + (green | 0) + ',' + (blue | 0) + ',' + (REST_ALPHA + lift * (0.9 - REST_ALPHA)) + ')';
            ctx.beginPath();
            ctx.arc(bx + ox, by + oy, 0.75 + lift * 1.05, 0, 6.2832);
            ctx.fill();
        }

        lastDraw = now;
        /* keep animating only while something is moving */
        if (!reduceMotion && (Math.abs(P.ts - P.s) > 0.005 || Math.abs(P.tx - P.x) > 0.3 || Math.abs(P.ty - P.y) > 0.3 || ripples.length || P.s > 0.01)) wake();
        else if (!reduceMotion) setTimeout(wake, Math.max(0, nextAmbient - now));
    }

    function wake() { if (!raf && !document.hidden) raf = requestAnimationFrame(draw); }

    window.addEventListener('pointermove', function (e) {
        if (e.pointerType === 'touch') return;
        P.tx = e.clientX; P.ty = e.clientY; P.ts = 1;
        if (P.x < -999) { P.x = P.tx; P.y = P.ty; }
        wake();
    }, { passive: true });

    document.documentElement.addEventListener('pointerleave', function () { P.ts = 0; wake(); });

    window.addEventListener('pointerdown', function (e) {
        var el = e.target;
        if (el && el.closest && el.closest('a, button, input, textarea, .projectCard, .modal-overlay, #lightbox')) return;
        ripples.push({ x: e.clientX, y: e.clientY, t: performance.now() });
        wake();
    }, { passive: true });

    var lastW = 0, lastH = 0;
    window.addEventListener('resize', function () {
        /* ignore the small height changes mobile browsers make while scrolling */
        if (window.innerWidth === lastW && Math.abs(window.innerHeight - lastH) < 120) return;
        lastW = window.innerWidth; lastH = window.innerHeight;
        size();
    });
    document.addEventListener('visibilitychange', wake);

    lastW = window.innerWidth; lastH = window.innerHeight;
    size();
})();
