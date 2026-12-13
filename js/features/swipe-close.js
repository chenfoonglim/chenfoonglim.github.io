/* ============================================================
   swipe-close.js: swipe down on a pop-up to close it (touch only).
   Used by the project dialog and the image viewer.

   The pop-up follows the finger and the dimmed background clears as
   it goes (--swipe, 0 to 1, read by dialogs.css). Letting go far
   enough down, or with a quick flick, closes it; otherwise it springs
   back.

   It only takes over when the finger moves mostly downwards and the
   content is already scrolled to its top. So scrolling a long project,
   swiping sideways through images and pinching to zoom still work.
   ============================================================ */

import { spring, animate, isSettled } from './springs.js';

const CLOSE_DISTANCE = 110;      // pixels: let go past this and it closes
const FLICK_SPEED = 0.5;         // pixels per millisecond: a flick this fast closes it sooner...
const FLICK_DISTANCE = 30;       // ...once it has moved this far
const DECIDE_AFTER = 3;          // pixels of movement before choosing between swipe and scroll
const BACK = { stiffness: 320, damping: 26 };
const AWAY = { stiffness: 170, damping: 24 };

/* dialog: the <dialog>. panel: the part that moves (also the part that
   scrolls). options.isBusy(): true while the panel is already animating.
   options.closesItself(): true when dialog.close() has its own closing
   animation, which then carries on from where the finger let go. */
export function closeOnSwipeDown(dialog, panel, options = {}) {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    let touch = null;            // the swipe in progress
    let offset = 0;              // how far down the panel is, in pixels
    let stop = null;

    function place(pixels) {
        offset = pixels;
        panel.style.translate = '0 ' + pixels.toFixed(1) + 'px';
        dialog.style.setProperty('--swipe', Math.min(Math.max(pixels / (window.innerHeight * 0.6), 0), 1).toFixed(3));
    }

    function reset() {
        if (stop) {
            stop();
            stop = null;
        }
        touch = null;
        offset = 0;
        panel.style.removeProperty('translate');
        dialog.style.removeProperty('--swipe');
    }

    function slideTo(target, startSpeed, settings, whenDone) {
        let speed = startSpeed;
        stop = animate(function (seconds) {
            let next;
            [next, speed] = spring(offset, speed, target, settings, seconds);
            place(next);
            // Sliding away is finished as soon as it's out of sight.
            if (target > 0 ? next > target * 0.95 : isSettled(next, speed, target)) {
                stop = null;
                whenDone();
                return false;
            }
            return true;
        });
    }

    function letGo(speed) {
        const far = offset > CLOSE_DISTANCE || (speed > FLICK_SPEED && offset > FLICK_DISTANCE);
        if (!far) {
            slideTo(0, speed * 1000, BACK, reset);
        } else if (calm.matches || (options.closesItself && options.closesItself())) {
            dialog.close();
        } else {
            slideTo(window.innerHeight, speed * 1000, AWAY, function () {
                dialog.close();
            });
        }
    }

    dialog.addEventListener('touchstart', function (event) {
        if (event.touches.length > 1) {
            // A second finger: it's a pinch, not a swipe.
            if (touch && touch.swiping) {
                letGo(0);
            }
            touch = null;
            return;
        }
        const zoomedIn = window.visualViewport && window.visualViewport.scale > 1.01;
        if (stop || zoomedIn || (options.isBusy && options.isBusy())) {
            return;
        }
        const finger = event.touches[0];
        touch = { x: finger.clientX, y: finger.clientY, swiping: false, lastY: finger.clientY, lastTime: event.timeStamp, speed: 0 };
    }, { passive: true });

    dialog.addEventListener('touchmove', function (event) {
        if (!touch) {
            return;
        }
        const finger = event.touches[0];
        const across = finger.clientX - touch.x;
        const down = finger.clientY - touch.y;

        if (!touch.swiping) {
            if (Math.hypot(across, down) < DECIDE_AFTER) {
                return;
            }
            const selectingText = String(window.getSelection()) !== '';
            if (down <= Math.abs(across) || panel.scrollTop > 0 || selectingText || !event.cancelable) {
                touch = null;        // a scroll or a sideways swipe: leave it to the browser
                return;
            }
            touch.swiping = true;
        }

        event.preventDefault();
        const time = event.timeStamp - touch.lastTime;
        if (time > 0) {
            touch.speed = touch.speed * 0.4 + ((finger.clientY - touch.lastY) / time) * 0.6;
        }
        touch.lastY = finger.clientY;
        touch.lastTime = event.timeStamp;
        place(Math.max(down, 0));
    }, { passive: false });

    dialog.addEventListener('touchend', function (event) {
        if (touch && touch.swiping) {
            // Holding still before letting go isn't a flick.
            const speed = event.timeStamp - touch.lastTime > 80 ? 0 : touch.speed;
            touch = null;
            letGo(speed);
        }
        touch = null;
    });

    dialog.addEventListener('touchcancel', function () {
        if (touch && touch.swiping) {
            slideTo(0, 0, BACK, reset);
        }
        touch = null;
    });

    dialog.addEventListener('close', reset);
}
