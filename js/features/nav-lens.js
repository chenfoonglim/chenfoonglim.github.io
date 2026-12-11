/* ============================================================
   nav-lens.js: the "liquid glass" lens in the phone nav bar.

   A single glass lens sits over the current section's icon:
   - When the current section changes (scrolling), the lens slides
     to the new icon on a spring, so it overshoots a little and
     settles.
   - Moving fast stretches it sideways and squashes it a little
     (like a drop of liquid); when it stops, the stretch wobbles
     back to round.
   - Pressing the bar lifts the lens slightly. Dragging moves it
     under your finger; letting go snaps it to the nearest icon and
     scrolls to that section. A plain tap on an icon works as a link.
   - The icon under the lens gets .is-under (blue, a little bigger).

   Phones only (the bar is at the bottom up to 600px wide). The
   motion is three springs; each frame they are stepped forward in
   time until everything has settled, then the animation sleeps.
   ============================================================ */

// Springs: stiffness pulls toward the target, damping slows it down.
// Less damping = more bounce.
const SLIDE = { stiffness: 170, damping: 15 };      // position: overshoots a little
const STRETCH = { stiffness: 260, damping: 11 };    // shape: wobbles when it stops
const PRESS = { stiffness: 420, damping: 18 };      // lift when touched

const STRETCH_PER_SPEED = 1 / 1600;      // how much a speed (px/second) stretches it
const MAX_STRETCH = 0.45;                // at most 45% wider
const PRESSED_SCALE = 1.12;
const DRAG_THRESHOLD = 6;                // pixels a finger must move before it counts as a drag
const LOCK_TIME = 1400;                  // ms to stay on a chosen icon while the page scrolls there

export function initNavLens() {
    const nav = document.querySelector('.site-nav');
    const lens = nav && nav.querySelector('.nav-lens');
    if (!lens) {
        return;
    }
    const links = Array.from(nav.querySelectorAll('.nav-link'));
    const phoneBar = window.matchMedia('(max-width: 600px)');
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Spring state. x is the lens centre, in pixels from the bar's left edge.
    let x = 0;
    let speed = 0;
    let targetX = 0;
    let stretch = 0;
    let stretchSpeed = 0;
    let press = 1;
    let pressSpeed = 0;
    let pressTarget = 1;

    let lockedLink = null;               // icon chosen by a tap or drag, held while the page scrolls
    let lockTimer = 0;
    let drag = null;                     // { pointerId, startX, isDragging } while a finger is down
    let ignoreNextClick = false;
    let frameRequest = 0;
    let lastTime = 0;
    let hasPosition = false;

    nav.classList.add('has-lens');

    function centreOf(link) {
        return link.offsetLeft + link.offsetWidth / 2;
    }

    function currentLink() {
        return lockedLink || links.find(function (link) {
            return link.classList.contains('is-active');
        }) || links[0];
    }

    function nearestLink(position) {
        let best = links[0];
        for (const link of links) {
            if (Math.abs(centreOf(link) - position) < Math.abs(centreOf(best) - position)) {
                best = link;
            }
        }
        return best;
    }

    function aimAtCurrentLink() {
        if (!drag || !drag.isDragging) {
            targetX = centreOf(currentLink());
        }
        if (!hasPosition) {
            x = targetX;                 // first time: start in place, no slide
            hasPosition = true;
        }
        wake();
    }

    // ── Animation ──

    function wake() {
        if (!frameRequest && phoneBar.matches) {
            lastTime = performance.now();
            frameRequest = requestAnimationFrame(step);
        }
    }

    /* One spring step: returns the new [value, speed]. */
    function spring(value, velocity, target, settings, seconds) {
        const damping = calm ? 2 * Math.sqrt(settings.stiffness) : settings.damping;
        const force = settings.stiffness * (target - value) - damping * velocity;
        velocity += force * seconds;
        return [value + velocity * seconds, velocity];
    }

    function step(now) {
        frameRequest = 0;
        // Small fixed steps keep the springs stable on any frame rate.
        let remaining = Math.min((now - lastTime) / 1000, 0.05);
        lastTime = now;
        while (remaining > 0) {
            const seconds = Math.min(remaining, 1 / 120);
            remaining -= seconds;

            [x, speed] = spring(x, speed, targetX, SLIDE, seconds);
            const stretchTarget = calm ? 0 : Math.min(MAX_STRETCH, Math.abs(speed) * STRETCH_PER_SPEED);
            [stretch, stretchSpeed] = spring(stretch, stretchSpeed, stretchTarget, STRETCH, seconds);
            [press, pressSpeed] = spring(press, pressSpeed, pressTarget, PRESS, seconds);
        }

        // Wider when stretched, a little flatter so it looks like the same amount of glass.
        const scaleX = press * (1 + stretch);
        const scaleY = press * (1 - stretch * 0.4);
        const left = x - lens.offsetWidth / 2;
        lens.style.transform = 'translate3d(' + left.toFixed(2) + 'px, 0, 0) scale(' + scaleX.toFixed(4) + ', ' + scaleY.toFixed(4) + ')';

        const under = nearestLink(x);
        for (const link of links) {
            link.classList.toggle('is-under', link === under);
        }

        const settled = Math.abs(targetX - x) < 0.3 && Math.abs(speed) < 2 &&
            Math.abs(stretch) < 0.002 && Math.abs(stretchSpeed) < 0.02 &&
            Math.abs(press - pressTarget) < 0.002 && Math.abs(pressSpeed) < 0.02;
        if (!settled || drag) {
            frameRequest = requestAnimationFrame(step);
        }
    }

    // ── Choosing an icon ──

    function lockTo(link) {
        lockedLink = link;
        clearTimeout(lockTimer);
        lockTimer = setTimeout(unlock, LOCK_TIME);
        aimAtCurrentLink();
    }

    function unlock() {
        lockedLink = null;
        aimAtCurrentLink();
    }

    function goTo(link) {
        lockTo(link);
        const section = document.querySelector(link.getAttribute('href'));
        if (section) {
            section.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });
            history.replaceState(null, '', link.getAttribute('href'));
        }
    }

    // ── Touch and mouse ──

    nav.addEventListener('pointerdown', function (event) {
        if (!phoneBar.matches || drag) {
            return;
        }
        drag = { pointerId: event.pointerId, startX: event.clientX, isDragging: false };
        pressTarget = PRESSED_SCALE;
        wake();
    });

    nav.addEventListener('pointermove', function (event) {
        if (!drag || event.pointerId !== drag.pointerId) {
            return;
        }
        if (!drag.isDragging && Math.abs(event.clientX - drag.startX) > DRAG_THRESHOLD) {
            drag.isDragging = true;
            nav.setPointerCapture(event.pointerId);
        }
        if (drag.isDragging) {
            const box = nav.getBoundingClientRect();
            const first = centreOf(links[0]);
            const last = centreOf(links[links.length - 1]);
            targetX = Math.max(first - 10, Math.min(last + 10, event.clientX - box.left));
            wake();
        }
    });

    function endPress(event) {
        if (!drag || event.pointerId !== drag.pointerId) {
            return;
        }
        const wasDragging = drag.isDragging;
        drag = null;
        pressTarget = 1;
        if (wasDragging) {
            ignoreNextClick = true;          // the click that follows a drag is not a tap
            setTimeout(function () {
                ignoreNextClick = false;
            }, 400);
            goTo(nearestLink(targetX));
        }
        wake();
    }
    nav.addEventListener('pointerup', endPress);
    nav.addEventListener('pointercancel', endPress);

    // Taps: move the lens straight away, before the page finishes scrolling.
    nav.addEventListener('click', function (event) {
        const link = event.target.closest('.nav-link');
        if (!link || !phoneBar.matches) {
            return;
        }
        if (ignoreNextClick) {
            event.preventDefault();
            ignoreNextClick = false;
            return;
        }
        lockTo(link);
    }, true);

    // ── Keeping up with the page ──

    // nav-highlight.js moves .is-active as the page scrolls.
    const classWatcher = new MutationObserver(function () {
        if (lockedLink && lockedLink.classList.contains('is-active')) {
            clearTimeout(lockTimer);
            lockTimer = setTimeout(unlock, 300);     // arrived: let scrolling take over again soon
        }
        aimAtCurrentLink();
    });
    for (const link of links) {
        classWatcher.observe(link, { attributes: true, attributeFilter: ['class'] });
    }

    window.addEventListener('resize', function () {
        hasPosition = false;
        aimAtCurrentLink();
    });
    phoneBar.addEventListener('change', function () {
        hasPosition = false;
        aimAtCurrentLink();
    });

    aimAtCurrentLink();
}
