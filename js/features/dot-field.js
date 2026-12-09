/* ============================================================
   dot-field.js: the grid of dots behind the whole page.

   - Resting dots are faint grey.
   - Near the pointer they push outward a little and take the
     accent colour (lighter blue on the left, accent on the right).
   - A click on empty space sends a ripple out from that point,
     and a soft ripple also starts somewhere every few seconds.
   - It only redraws while something is moving, so it costs
     nothing when the page is still.

   Colours come from css/tokens.css:
   --color-accent-light, --color-accent, --dot-color, --dot-opacity.
   ============================================================ */

const DOT_SPACING_DESKTOP = 17;          // pixels between dots
const DOT_SPACING_PHONE = 15;
const PHONE_WIDTH = 700;
const POINTER_RADIUS = 120;              // how far the pointer's pull reaches
const POINTER_PUSH = 11;                 // how far dots move away from the pointer
const RIPPLE_PUSH = 6;
const CLICK_RIPPLE_DURATION = 1700;      // milliseconds
const CLICK_RIPPLE_SPEED = 720;          // pixels travelled over the whole ripple
const AMBIENT_RIPPLE_DURATION = 2800;
const AMBIENT_RIPPLE_SPEED = 560;
const AMBIENT_RIPPLE_EVERY = 6500;       // milliseconds between automatic ripples

export function initDotField() {
    const canvas = document.getElementById('dot-field');
    if (!canvas || !canvas.getContext) {
        return;
    }

    const context = canvas.getContext('2d');
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);

    const colors = {
        left: readCssColor('--color-accent-light', [169, 196, 238]),
        right: readCssColor('--color-accent', [143, 179, 232]),
        rest: readCssColor('--dot-color', [142, 152, 164])
    };
    const restingOpacity = parseFloat(readCssValue('--dot-opacity')) || 0.16;

    let width = 0;
    let height = 0;
    let dots = [];          // [{ x, y }, ...] resting positions

    // The pointer is eased toward where the mouse really is, so dots follow smoothly.
    const pointer = {
        x: -9999, y: -9999,           // eased position
        targetX: -9999, targetY: -9999,
        strength: 0,                  // 0 = no effect, 1 = full effect
        targetStrength: 0
    };

    let ripples = [];       // [{ x, y, startTime, isAmbient }, ...]
    let nextAmbientRippleTime = 0;
    let frameRequest = 0;

    function resizeCanvas() {
        width = window.innerWidth;
        height = window.innerHeight;
        canvas.width = Math.round(width * pixelRatio);
        canvas.height = Math.round(height * pixelRatio);
        canvas.style.width = width + 'px';
        canvas.style.height = height + 'px';
        context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);

        const spacing = width < PHONE_WIDTH ? DOT_SPACING_PHONE : DOT_SPACING_DESKTOP;
        dots = [];
        for (let y = spacing / 2; y < height + spacing; y += spacing) {
            for (let x = spacing / 2; x < width + spacing; x += spacing) {
                dots.push({ x: x, y: y });
            }
        }
        requestFrame();
    }

    function drawFrame(now) {
        frameRequest = 0;
        easePointer();
        addAmbientRippleIfDue(now);
        removeFinishedRipples(now);

        context.clearRect(0, 0, width, height);
        for (const dot of dots) {
            drawDot(dot, now);
        }

        if (isStillMoving()) {
            requestFrame();
        } else if (!reduceMotion) {
            // Nothing moving: wake up again for the next automatic ripple.
            setTimeout(requestFrame, Math.max(0, nextAmbientRippleTime - now));
        }
    }

    function drawDot(dot, now) {
        let offsetX = 0;
        let offsetY = 0;
        let lift = 0;       // 0 = resting grey, 1 = full accent colour

        // Pull from the pointer: strongest at the pointer, fading with distance.
        if (pointer.strength > 0.01) {
            const dx = dot.x - pointer.x;
            const dy = dot.y - pointer.y;
            const distanceSquared = dx * dx + dy * dy;
            const influence = Math.exp(-distanceSquared / (2 * POINTER_RADIUS * POINTER_RADIUS)) * pointer.strength;
            if (influence > 0.003) {
                const distance = Math.sqrt(distanceSquared) || 1;
                offsetX += (dx / distance) * influence * POINTER_PUSH;
                offsetY += (dy / distance) * influence * POINTER_PUSH;
                lift = influence;
            }
        }

        // Ripples: a ring that travels outward and fades.
        for (const ripple of ripples) {
            const duration = ripple.isAmbient ? AMBIENT_RIPPLE_DURATION : CLICK_RIPPLE_DURATION;
            const speed = ripple.isAmbient ? AMBIENT_RIPPLE_SPEED : CLICK_RIPPLE_SPEED;
            const strength = ripple.isAmbient ? 0.45 : 1;
            const progress = (now - ripple.startTime) / duration;

            const dx = dot.x - ripple.x;
            const dy = dot.y - ripple.y;
            const distance = Math.sqrt(dx * dx + dy * dy) || 1;
            const distanceFromRing = distance - progress * speed;
            const ring = Math.exp(-(distanceFromRing * distanceFromRing) / 800) * (1 - progress) * strength;

            if (ring > 0.003) {
                offsetX += (dx / distance) * ring * RIPPLE_PUSH;
                offsetY += (dy / distance) * ring * RIPPLE_PUSH;
                lift += ring;
            }
        }

        lift = Math.min(lift, 1);

        // Accent colour blends from the light shade (left) to the main shade (right).
        const across = dot.x / width;
        const accent = mixColors(colors.left, colors.right, across);
        const color = mixColors(colors.rest, accent, lift);
        const opacity = restingOpacity + lift * (0.9 - restingOpacity);
        const radius = 0.75 + lift * 1.05;

        context.fillStyle = 'rgba(' + color[0] + ',' + color[1] + ',' + color[2] + ',' + opacity + ')';
        context.beginPath();
        context.arc(dot.x + offsetX, dot.y + offsetY, radius, 0, Math.PI * 2);
        context.fill();
    }

    function easePointer() {
        pointer.strength += (pointer.targetStrength - pointer.strength) * 0.07;
        pointer.x += (pointer.targetX - pointer.x) * 0.16;
        pointer.y += (pointer.targetY - pointer.y) * 0.16;
    }

    function addAmbientRippleIfDue(now) {
        if (reduceMotion || now < nextAmbientRippleTime) {
            return;
        }
        ripples.push({ x: Math.random() * width, y: Math.random() * height, startTime: now, isAmbient: true });
        nextAmbientRippleTime = now + AMBIENT_RIPPLE_EVERY;
    }

    function removeFinishedRipples(now) {
        ripples = ripples.filter(function (ripple) {
            const duration = ripple.isAmbient ? AMBIENT_RIPPLE_DURATION : CLICK_RIPPLE_DURATION;
            return now - ripple.startTime < duration;
        });
    }

    function isStillMoving() {
        if (reduceMotion) {
            return false;
        }
        const pointerSettling = Math.abs(pointer.targetStrength - pointer.strength) > 0.005
            || Math.abs(pointer.targetX - pointer.x) > 0.3
            || Math.abs(pointer.targetY - pointer.y) > 0.3;
        return pointerSettling || ripples.length > 0 || pointer.strength > 0.01;
    }

    function requestFrame() {
        if (!frameRequest && !document.hidden) {
            frameRequest = requestAnimationFrame(drawFrame);
        }
    }

    // ── Events ──

    window.addEventListener('pointermove', function (event) {
        if (event.pointerType === 'touch') {
            return;
        }
        if (pointer.x < -999) {
            // First movement: start the eased position at the pointer.
            pointer.x = event.clientX;
            pointer.y = event.clientY;
        }
        pointer.targetX = event.clientX;
        pointer.targetY = event.clientY;
        pointer.targetStrength = 1;
        requestFrame();
    }, { passive: true });

    document.documentElement.addEventListener('pointerleave', function () {
        pointer.targetStrength = 0;
        requestFrame();
    });

    // A click on empty space starts a ripple (not on links, buttons, cards or dialogs).
    window.addEventListener('pointerdown', function (event) {
        const target = event.target;
        const clickedSomethingInteractive = target.closest && target.closest('a, button, input, textarea, .project-card, dialog');
        if (clickedSomethingInteractive) {
            return;
        }
        ripples.push({ x: event.clientX, y: event.clientY, startTime: performance.now(), isAmbient: false });
        requestFrame();
    }, { passive: true });

    // Mobile browsers change the height slightly while scrolling; ignore that.
    let lastWidth = window.innerWidth;
    let lastHeight = window.innerHeight;
    window.addEventListener('resize', function () {
        const widthChanged = window.innerWidth !== lastWidth;
        const heightChangedALot = Math.abs(window.innerHeight - lastHeight) > 120;
        if (!widthChanged && !heightChangedALot) {
            return;
        }
        lastWidth = window.innerWidth;
        lastHeight = window.innerHeight;
        resizeCanvas();
    });

    document.addEventListener('visibilitychange', requestFrame);

    resizeCanvas();
}

// ── Helpers ──

function readCssValue(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/* Reads a CSS colour variable as [red, green, blue]. */
function readCssColor(name, fallback) {
    const value = readCssValue(name);
    if (!value) {
        return fallback;
    }
    // Let the browser parse any colour format, then read back its #rrggbb form.
    const probe = document.createElement('canvas').getContext('2d');
    probe.fillStyle = value;
    const hex = probe.fillStyle;
    if (hex.charAt(0) !== '#') {
        return fallback;
    }
    return [
        parseInt(hex.slice(1, 3), 16),
        parseInt(hex.slice(3, 5), 16),
        parseInt(hex.slice(5, 7), 16)
    ];
}

/* Mixes two [r, g, b] colours. amount 0 = first colour, 1 = second colour. */
function mixColors(first, second, amount) {
    return [
        Math.round(first[0] + (second[0] - first[0]) * amount),
        Math.round(first[1] + (second[1] - first[1]) * amount),
        Math.round(first[2] + (second[2] - first[2]) * amount)
    ];
}
