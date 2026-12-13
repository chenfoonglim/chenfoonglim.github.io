/* ============================================================
   nav-lens.js: the "liquid glass" lens in the nav bar (the icon
   bar at the bottom on phones, the text pill at the top on bigger
   screens).

   A single glass lens sits over the current section's link:
   - When the current section changes (scrolling), the lens slides
     to the new link on a spring, so it overshoots a little and
     settles. On the text pill it also grows or shrinks to fit each
     word.
   - Moving fast stretches it sideways and squashes it a little
     (like a drop of liquid); when it stops, the stretch wobbles
     back to round.
   - The bar is the lens's box: it never pokes out. Pushed against
     an end (dragging past the last icon, or overshooting on the
     way there), it squashes flat against the edge and bulges a
     little taller instead.
   - Pressing the bar lifts the lens slightly. Dragging (finger or
     mouse) moves it along; letting go snaps it to the nearest link
     and scrolls to that section. A plain tap or click works as a link.
   - Whatever is under the lens shows blue: it carries a blue copy of
     the links and shows it only inside itself, so a word half under
     it is half blue (js/features/lens-view.js). In Chrome and Edge the
     copy also bends near the rim with a thin rainbow fringe. The link
     nearest the lens gets .is-under.

   The motion is four springs; each frame they are stepped forward in
   time until everything has settled, then the animation sleeps.
   ============================================================ */

import { createLensView } from './lens-view.js';

// Springs: stiffness pulls toward the target, damping slows it down.
// Less damping = more bounce.
const SLIDE = { stiffness: 170, damping: 15 };      // position: overshoots a little
const RESIZE = { stiffness: 220, damping: 20 };     // width, when moving between words of different length
const STRETCH = { stiffness: 260, damping: 11 };    // shape: wobbles when it stops
const PRESS = { stiffness: 420, damping: 18 };      // lift when touched

const STRETCH_PER_SPEED = 1 / 1600;      // how much a speed (px/second) stretches it
const MAX_STRETCH = 0.45;                // at most 45% wider
const PRESSED_SCALE = 1.12;
const WALL_GAP = 2;                      // pixels kept between the lens and the bar's edge
const DRAG_PAST_END = 16;                // most a drag can push past the end icons (it squashes); feels like a rubber band
const BULGE = 0.6;                       // how much taller it gets when squashed against an edge
const DRAG_THRESHOLD = 6;                // pixels a finger must move before it counts as a drag
const LOCK_TIME = 1400;                  // ms to stay on a chosen icon while the page scrolls there

export function initNavLens() {
    const nav = document.querySelector('.site-nav');
    const lens = nav && nav.querySelector('.nav-lens');
    if (!lens) {
        return;
    }
    const links = Array.from(nav.querySelectorAll('.nav-link'));
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lensView = createLensView(nav, lens, links);
    let lensTop = 0;
    let lensHeight = 0;

    // Spring state. x is the lens centre, in pixels from the bar's left edge.
    let x = 0;
    let speed = 0;
    let targetX = 0;
    let width = 0;
    let widthSpeed = 0;
    let targetWidth = 0;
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
        const link = currentLink();
        if (!drag || !drag.isDragging) {
            targetX = centreOf(link);
            targetWidth = link.offsetWidth;
        }
        // All links in a bar share a height and top, so these just follow.
        lensTop = link.offsetTop;
        lensHeight = link.offsetHeight;
        lens.style.top = lensTop + 'px';
        lens.style.height = lensHeight + 'px';
        if (!hasPosition) {
            x = targetX;                 // first time (or new layout): start in place, no slide
            width = targetWidth;
            hasPosition = true;
        }
        wake();
    }

    // ── Animation ──

    function wake() {
        if (!frameRequest && nav.offsetWidth > 0) {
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
            [width, widthSpeed] = spring(width, widthSpeed, targetWidth, RESIZE, seconds);
            const stretchTarget = calm ? 0 : Math.min(MAX_STRETCH, Math.abs(speed) * STRETCH_PER_SPEED);
            [stretch, stretchSpeed] = spring(stretch, stretchSpeed, stretchTarget, STRETCH, seconds);
            [press, pressSpeed] = spring(press, pressSpeed, pressTarget, PRESS, seconds);
        }

        // Wider when stretched, a little flatter so it looks like the same amount of glass.
        let scaleX = press * (1 + stretch);
        let scaleY = press * (1 - stretch * 0.4);
        const roundedWidth = Math.round(width);
        if (lens.style.width !== roundedWidth + 'px') {
            lens.style.width = roundedWidth + 'px';
        }

        // Keep it inside the bar: cut off whatever would poke past an edge,
        // so it flattens against the wall, and bulge taller to make up for it.
        let lensLeft = x - roundedWidth * scaleX / 2;
        let lensRight = x + roundedWidth * scaleX / 2;
        const wallLeft = WALL_GAP;
        const wallRight = nav.clientWidth - WALL_GAP;
        lensLeft = Math.max(lensLeft, wallLeft);
        lensRight = Math.min(lensRight, wallRight);
        const squeezedScaleX = Math.max(lensRight - lensLeft, roundedWidth * 0.5) / roundedWidth;
        const squeeze = 1 - squeezedScaleX / scaleX;           // 0 = free, higher = more squashed
        scaleX = squeezedScaleX;
        scaleY *= 1 + squeeze * BULGE;
        const tallest = (nav.clientHeight - WALL_GAP * 2) / lens.offsetHeight;
        scaleY = Math.min(scaleY, tallest);                    // and never taller than the bar
        const centre = (lensLeft + lensRight) / 2;

        const left = centre - roundedWidth / 2;
        lens.style.transform = 'translate3d(' + left.toFixed(2) + 'px, 0, 0) scale(' + scaleX.toFixed(4) + ', ' + scaleY.toFixed(4) + ')';
        lensView.update({ left: left, top: lensTop, width: roundedWidth, height: lensHeight, scaleX: scaleX, scaleY: scaleY });

        const under = nearestLink(x);
        for (const link of links) {
            link.classList.toggle('is-under', link === under);
        }

        const settled = Math.abs(targetX - x) < 0.3 && Math.abs(speed) < 2 &&
            Math.abs(targetWidth - width) < 0.3 && Math.abs(widthSpeed) < 2 &&
            Math.abs(stretch) < 0.002 && Math.abs(stretchSpeed) < 0.02 &&
            Math.abs(press - pressTarget) < 0.002 && Math.abs(pressSpeed) < 0.02;
        if (!settled || drag) {
            frameRequest = requestAnimationFrame(step);
        }
    }

    /* Past the end icons the lens follows less and less (never more than
       DRAG_PAST_END), so pushing on feels like pressing into the wall. */
    function pastEndsWithResistance(position, first, last) {
        function give(distance) {
            return DRAG_PAST_END * (1 - Math.exp(-distance / DRAG_PAST_END));
        }
        if (position < first) {
            return first - give(first - position);
        }
        if (position > last) {
            return last + give(position - last);
        }
        return position;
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
            window.dispatchEvent(new CustomEvent('swarm-jump', { detail: section.id }));   // the background starts changing too
            section.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });
            history.replaceState(null, '', link.getAttribute('href'));
        }
    }

    // ── Touch and mouse ──

    nav.addEventListener('pointerdown', function (event) {
        if (drag || event.button > 0) {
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
            try {
                nav.setPointerCapture(event.pointerId);    // keep getting moves even off the bar
            } catch (error) {
                // The pointer already ended (very quick flick): nothing to capture.
            }
        }
        if (drag.isDragging) {
            const box = nav.getBoundingClientRect();
            const first = centreOf(links[0]);
            const last = centreOf(links[links.length - 1]);
            targetX = pastEndsWithResistance(event.clientX - box.left, first, last);
            targetWidth = nearestLink(targetX).offsetWidth;     // takes the size of the word it's over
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
    // Listen on the whole window: a finger or mouse can be let go outside the bar.
    window.addEventListener('pointerup', endPress, true);
    window.addEventListener('pointercancel', endPress, true);

    // Taps: move the lens straight away, before the page finishes scrolling.
    nav.addEventListener('click', function (event) {
        const link = event.target.closest('.nav-link');
        if (!link) {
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

    // Links change size when the layout switches (phone bar <-> text pill)
    // or the font finishes loading: jump the lens into place.
    const sizeWatcher = new ResizeObserver(function () {
        hasPosition = false;
        aimAtCurrentLink();
    });
    for (const link of links) {
        sizeWatcher.observe(link);
    }

    // Stop the browser from dragging the link itself (a ghost image) with the mouse.
    nav.addEventListener('dragstart', function (event) {
        event.preventDefault();
    });

    aimAtCurrentLink();
}
