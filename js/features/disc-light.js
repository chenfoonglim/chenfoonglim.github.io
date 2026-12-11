/* ============================================================
   disc-light.js: the light on the glass disc behind the hero photo.

   It treats the mouse as a lamp shining on a curved glass disc, and
   sets three CSS variables on .hero-photo-circle that hero.css draws
   from:
     --disc-angle  which way the light comes from (degrees, 0 = up,
                   clockwise), so the rim and the reflection face it
     --disc-spot   where the reflection sits, 0 = middle, 1 = at the
                   edge. Like a convex mirror: with the lamp straight
                   in front the reflection is in the middle, and it
                   slides out towards the edge as the lamp moves away
     --disc-light  how strong it is (0 to 1). Glass reflects more at a
                   slant, so it's a little brighter towards the edge,
                   and it fades as the mouse moves far away
   All three follow the mouse on springs, so the light glides and
   settles instead of being stuck to the pointer. With no mouse (phones,
   or the mouse has left the page) it rests as if lit from the top left.
   ============================================================ */

import { spring, animate, isSettled } from './springs.js';

const TURN = { stiffness: 90, damping: 14 };      // direction: glides round, a touch of overshoot
const SLIDE = { stiffness: 110, damping: 17 };    // reflection position
const FADE = { stiffness: 70, damping: 15 };      // brightness
const REST = { x: -0.64, y: -0.77, spot: 0.62, light: 0.55 };   // lit from the top left

export function initDiscLight() {
    const disc = document.querySelector('.hero-photo-circle');
    if (!disc) {
        return;
    }
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

    // Current values and speeds; x/y is the direction to the light.
    const now = { x: REST.x, y: REST.y, spot: REST.spot, light: REST.light };
    const speed = { x: 0, y: 0, spot: 0, light: 0 };
    let goal = Object.assign({}, REST);
    let stop = null;
    let onScreen = true;

    function draw() {
        const angle = Math.atan2(now.x, -now.y) * 180 / Math.PI;
        disc.style.setProperty('--disc-angle', angle.toFixed(1) + 'deg');
        disc.style.setProperty('--disc-spot', Math.min(Math.max(now.spot, 0), 1).toFixed(3));
        disc.style.setProperty('--disc-light', Math.min(Math.max(now.light, 0), 1).toFixed(3));
    }

    function run() {
        if (calm.matches) {
            Object.assign(now, goal);
            draw();
            return;
        }
        if (stop) {
            return;
        }
        stop = animate(function (seconds) {
            [now.x, speed.x] = spring(now.x, speed.x, goal.x, TURN, seconds);
            [now.y, speed.y] = spring(now.y, speed.y, goal.y, TURN, seconds);
            [now.spot, speed.spot] = spring(now.spot, speed.spot, goal.spot, SLIDE, seconds);
            [now.light, speed.light] = spring(now.light, speed.light, goal.light, FADE, seconds);
            draw();
            const settled = ['x', 'y', 'spot', 'light'].every(function (key) {
                return isSettled(now[key], speed[key], goal[key]);
            });
            if (settled || !onScreen) {
                stop = null;
                return false;
            }
            return true;
        });
    }

    function aimAt(pointerX, pointerY) {
        const box = disc.getBoundingClientRect();
        const radius = box.width / 2;
        const dx = pointerX - (box.left + radius);
        const dy = pointerY - (box.top + radius);
        const distance = Math.hypot(dx, dy);
        const away = distance / radius;          // 1 = on the edge
        goal = {
            x: distance > 1 ? dx / distance : REST.x,
            y: distance > 1 ? dy / distance : REST.y,
            spot: Math.min(away / 1.6, 1),
            // over the disc: 0.75 in the middle up to 1 at the edge; outside it fades to 0.3
            light: away <= 1 ? 0.75 + 0.25 * away : Math.max(0.3, 1 - (away - 1) * 0.25),
        };
        run();
    }

    function rest() {
        goal = Object.assign({}, REST);
        run();
    }

    document.addEventListener('pointermove', function (event) {
        if (onScreen && event.pointerType === 'mouse') {
            aimAt(event.clientX, event.clientY);
        }
    }, { passive: true });

    document.documentElement.addEventListener('pointerleave', rest);
    window.addEventListener('blur', rest);

    // No work while the hero is scrolled away.
    new IntersectionObserver(function (entries) {
        onScreen = entries[0].isIntersecting;
        if (onScreen) {
            run();
        }
    }).observe(disc);

    draw();
}
