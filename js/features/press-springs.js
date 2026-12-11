/* ============================================================
   press-springs.js: buttons, links styled as buttons and form fields
   react to a press with the same springy feel as the nav lens and the
   skill tags: they swell while pressed and wobble (stretch and squash)
   as they're let go. Keyboard presses (Enter, Space) give a smaller
   wobble.

   The motion goes on the CSS `scale` property, not `transform`, so it
   adds to any transform an element already has (hover zooms, the
   lightbox arrows' centring).

   Big things move less than small ones: the swell is a few pixels, not
   a fixed percentage, so a wide text box only grows slightly.
   Skill tags (skills.js), nav links (the lens) and project cards (their
   own layered motion) are left out. Nothing moves for visitors who ask
   for reduced motion.
   ============================================================ */

import { spring, animate, isSettled } from './springs.js';

const SPRINGY = [
    '.button', '.social-link', '.icon-button', '.project-tab', '.form-result-button',
    '.hero-copy-cv', '[data-open-project]',
    'input:not([type="hidden"])', 'textarea', 'select',
].join(', ');
const LEFT_OUT = '.skill-tag, .nav-link, .project-card';

const SWELL = { stiffness: 380, damping: 16 };      // the same feel as the skill tags
const WOBBLE = { stiffness: 300, damping: 9 };
const SWELL_PIXELS = 7;          // how much bigger a pressed thing gets, across its longest side
const MAX_SWELL = 0.12;          // never more than 12% (small icons)
const WOBBLE_KICK = 1.8;         // how hard it wobbles when let go (for the biggest swell)
const KEY_WOBBLE = 0.5;          // keyboard presses wobble this much of that

const states = new WeakMap();
const pressedStates = new Set();

export function initPressSprings() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        return;
    }

    document.addEventListener('pointerdown', function (event) {
        if (event.button !== 0) {
            return;
        }
        const element = springyTarget(event.target);
        if (element) {
            const state = stateOf(element);
            state.pressed = true;
            state.pointerId = event.pointerId;
            run(state);
        }
    });

    function release(event) {
        for (const state of pressedStates) {
            if (state.pointerId === event.pointerId) {
                letGo(state, 1);
            }
        }
    }
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);

    // Keyboard presses (a click with no pointer behind it) get a small wobble.
    document.addEventListener('click', function (event) {
        if (event.detail !== 0) {
            return;
        }
        const element = springyTarget(event.target);
        if (element) {
            letGo(stateOf(element), KEY_WOBBLE);
        }
    });
}

function springyTarget(target) {
    if (!(target instanceof Element)) {
        return null;
    }
    const element = target.closest(SPRINGY);
    if (!element || element.closest(LEFT_OUT) || element.disabled) {
        return null;
    }
    return element;
}

function stateOf(element) {
    let state = states.get(element);
    if (!state) {
        state = {
            element: element,
            pressed: false,
            pointerId: null,
            swell: 1,
            swellSpeed: 0,
            wobble: 0,
            wobbleSpeed: 0,
            stop: null,
        };
        states.set(element, state);
    }
    return state;
}

// How much this element swells: a few pixels across its longest side.
function swellFor(element) {
    const box = element.getBoundingClientRect();
    const longest = Math.max(box.width, box.height, 1);
    return Math.min(MAX_SWELL, SWELL_PIXELS / longest);
}

function letGo(state, strength) {
    state.pressed = false;
    pressedStates.delete(state);
    // The wobble kick scales with how much it swelled, so big things wobble less.
    state.wobbleSpeed += WOBBLE_KICK * strength * (swellFor(state.element) / MAX_SWELL);
    run(state);
}

function run(state) {
    if (state.pressed) {
        pressedStates.add(state);
    }
    if (state.stop) {
        return;                  // already moving; the running loop picks up the change
    }
    const element = state.element;
    const swellAmount = swellFor(element);
    state.stop = animate(function (seconds) {
        const target = state.pressed ? 1 + swellAmount : 1;
        [state.swell, state.swellSpeed] = spring(state.swell, state.swellSpeed, target, SWELL, seconds);
        [state.wobble, state.wobbleSpeed] = spring(state.wobble, state.wobbleSpeed, 0, WOBBLE, seconds);

        // Stretch one way, squash the other, like the lens.
        const scaleX = state.swell * (1 + state.wobble);
        const scaleY = state.swell * (1 - state.wobble * 0.6);

        if (!state.pressed && isSettled(state.swell, state.swellSpeed, 1) &&
            isSettled(state.wobble, state.wobbleSpeed, 0)) {
            element.style.removeProperty('scale');
            state.swell = 1;
            state.wobble = 0;
            state.stop = null;
            return false;
        }
        element.style.scale = scaleX.toFixed(4) + ' ' + scaleY.toFixed(4);
        return true;
    });
}
