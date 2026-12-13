/* ============================================================
   card-motion.js: how a project card moves while it's in use (under
   the mouse, focused with the keyboard, or in the middle of the strip on phones).

   Everything runs on springs (springs.js), each part on its own:
     - the card lifts a little
     - the text sheet slides up over the photo
     - the lines of text trail behind the sheet and catch up one after
       another, ending slightly spread out, as if the sheet unfolded
     - the photo zooms in slowly and drifts against the mouse, so it
       looks further away than the sheet
   Pressing pushes the sheet part of the way back down. Because they're
   springs, leaving halfway through just turns the motion around.

   Distances are small enough that the sheet never shows a gap at the
   bottom or the photo's lower edge: if you raise RISE, also raise
   --sheet-spare and the solid part of the sheet in portfolio.css.
   Nothing moves for visitors who ask for reduced motion.
   ============================================================ */

import { spring, animate } from './springs.js';

const LIFT = 4;              // pixels the whole card lifts (the strip cuts it off past 8)
const RISE = 18;             // pixels the sheet slides up over the photo
const FOLLOW = 3;            // pixels the sheet follows the mouse up and down
const ZOOM = 0.08;           // how much the photo grows
const PHOTO_RISE = 8;        // pixels the photo moves up with the sheet
const DRIFT = 5;             // pixels the photo drifts against the mouse
const PRESSED = 0.45;        // how far up the sheet stays while pressed

const SHEET = { stiffness: 260, damping: 17 };
const PHOTO = { stiffness: 80, damping: 16 };
const POINTER = { stiffness: 120, damping: 18 };

// The sheet's lines, top to bottom, and how far each ends up below its usual spot.
const LINES = [
    { selector: '.project-card-type', spread: 0 },
    { selector: '.project-card-title', spread: 0 },
    { selector: '.project-card-summary', spread: 3 },
    { selector: '.project-card-tools', spread: 7 },
    { selector: '.project-card-year', spread: 11 },
];

export function initCardMotion() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        return;
    }
    for (const card of document.querySelectorAll('.project-card')) {
        setUpCard(card);
    }
}

function setUpCard(card) {
    // Hover is read from the card's slot in the strip, which stays put. The
    // card itself lifts away from a mouse on its bottom edge, which made the
    // hover flicker on and off there.
    const slot = card.parentElement;
    const sheet = card.querySelector('.project-card-body');
    const photo = card.querySelector('.project-card-image');
    const lines = LINES.map(function (line, index) {
        return {
            element: card.querySelector(line.selector),
            spread: line.spread,
            settings: { stiffness: 230 - index * 32, damping: 18 - index },
            motion: makeMotion(),
        };
    });
    const sheetMotion = makeMotion();
    const photoMotion = makeMotion();
    const pointerX = makeMotion();      // -1 (left/top edge) to 1 (right/bottom edge)
    const pointerY = makeMotion();
    let pressed = false;
    let running = false;

    function update() {
        const inUse = slot.matches(':hover') || card.matches('.is-centred') || Boolean(card.querySelector(':focus-visible'));
        sheetMotion.target = inUse ? (pressed ? PRESSED : 1) : 0;
        photoMotion.target = inUse ? 1 : 0;
        for (const line of lines) {
            line.motion.target = sheetMotion.target;
        }
        if (!inUse) {
            pointerX.target = 0;
            pointerY.target = 0;
        }
        if (!running) {
            running = true;
            animate(step);
        }
    }

    function step(seconds) {
        let moving = advance(sheetMotion, SHEET, seconds);
        moving = advance(photoMotion, PHOTO, seconds) || moving;
        moving = advance(pointerX, POINTER, seconds) || moving;
        moving = advance(pointerY, POINTER, seconds) || moving;
        for (const line of lines) {
            moving = advance(line.motion, line.settings, seconds) || moving;
        }
        draw();
        running = moving;
        return moving;
    }

    function draw() {
        const up = sheetMotion.value;
        const near = photoMotion.value;
        move(card, 0, -LIFT * up);
        move(sheet, 0, -RISE * up + FOLLOW * pointerY.value * up);
        move(photo, -DRIFT * pointerX.value * near, -PHOTO_RISE * near - DRIFT * 0.5 * pointerY.value * near);
        photo.style.scale = near === 0 ? '' : (1 + ZOOM * near).toFixed(4);
        for (const line of lines) {
            // Behind the sheet while it catches up, then its share of the spread.
            move(line.element, 0, RISE * (up - line.motion.value) + line.spread * line.motion.value);
        }
    }

    slot.addEventListener('pointerenter', update);
    slot.addEventListener('pointerleave', function () {
        pressed = false;
        update();
    });
    slot.addEventListener('pointermove', function (event) {
        if (event.pointerType !== 'mouse') {
            return;
        }
        const box = slot.getBoundingClientRect();
        pointerX.target = ((event.clientX - box.left) / box.width) * 2 - 1;
        pointerY.target = ((event.clientY - box.top) / box.height) * 2 - 1;
        update();
    });
    card.addEventListener('pointerdown', function () {
        pressed = true;
        update();
    });
    for (const name of ['pointerup', 'pointercancel']) {
        window.addEventListener(name, function () {
            if (pressed) {
                pressed = false;
                update();
            }
        });
    }
    card.addEventListener('focusin', update);
    card.addEventListener('focusout', function () {
        requestAnimationFrame(update);      // once focus has really moved
    });

    // Phones: centred-card.js marks the middle card with .is-centred.
    let wasCentred = card.classList.contains('is-centred');
    new MutationObserver(function () {
        const isCentred = card.classList.contains('is-centred');
        if (isCentred !== wasCentred) {
            wasCentred = isCentred;
            update();
        }
    }).observe(card, { attributes: true, attributeFilter: ['class'] });
    if (wasCentred) {
        update();
    }
}

function makeMotion() {
    return { value: 0, speed: 0, target: 0 };
}

/* Moves one spring on. Returns false once it has come to rest. */
function advance(motion, settings, seconds) {
    [motion.value, motion.speed] = spring(motion.value, motion.speed, motion.target, settings, seconds);
    if (Math.abs(motion.value - motion.target) < 0.002 && Math.abs(motion.speed) < 0.02) {
        motion.value = motion.target;
        motion.speed = 0;
        return false;
    }
    return true;
}

/* Uses the CSS translate property; removed when there's nothing to move. */
function move(element, x, y) {
    const still = Math.abs(x) < 0.005 && Math.abs(y) < 0.005;
    element.style.translate = still ? '' : x.toFixed(2) + 'px ' + y.toFixed(2) + 'px';
}
