/* ============================================================
   skills.js: the "Skills & tools" tags in About.

   - A tag with a dot is a tool used in at least one project.
     Clicking it opens a small pop-up next to it listing those
     projects (thumbnail, title, type and year); clicking a project
     opens its usual project pop-up (project-dialog.js).
   - Clicking anywhere on the skills card sends a ripple through the
     background dots: this sends a "swarm-ripple" event that
     js/features/swarm.js listens for.
   - The tags are springy, like the nav lens: they swell a little
     under the mouse and lean toward it, lift when pressed, and
     wobble (stretch and squash) when let go.
   - The pop-up blobs out of the tag: it grows from the tag's centre,
     wider first and then taller, overshooting a little, with its
     corners starting fully round. Closing shrinks it back into the tag.

   The pop-up is a native popover (#skill-popover in the template,
   popover="manual" so the closing can be animated). This file closes
   it on a click outside, Escape, scrolling or resizing.
   ============================================================ */

import { spring, animate, isSettled } from './springs.js';

const GAP = 8;                           // pixels between the tag and the pop-up
const EDGE = 12;                         // keep the pop-up this far inside the window

// Tags
const TAG_SCALE = { stiffness: 380, damping: 16 };
const TAG_WOBBLE = { stiffness: 300, damping: 9 };
const TAG_LEAN = { stiffness: 260, damping: 18 };
const HOVER_SCALE = 1.06;
const PRESSED_SCALE = 1.12;
const WOBBLE_KICK = 1.8;                 // how hard letting go sets off the wobble
const MAX_LEAN = 3;                      // pixels a tag leans toward the mouse

// Pop-up
const BLOB_WIDE = { stiffness: 230, damping: 18 };    // grows sideways first...
const BLOB_TALL = { stiffness: 170, damping: 14.5 };   // ...then down, with more bounce
const BLOB_CLOSE = { stiffness: 520, damping: 34 };   // closing: quick, no bounce
const BLOB_START_X = 0.25;
const BLOB_START_Y = 0.12;

export function initSkills(skills, projects) {
    const card = document.querySelector('.about-skills');
    const popover = document.getElementById('skill-popover');
    if (!card || !popover || !skills || !popover.showPopover) {
        return;
    }
    const title = document.getElementById('skill-popover-title');
    const list = document.getElementById('skill-popover-list');
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let openTag = null;

    if (!calm) {
        for (const tag of card.querySelectorAll('.skill-tag')) {
            makeSpringy(tag);
        }
    }

    // ── Ripple ──

    card.addEventListener('pointerdown', function (event) {
        window.dispatchEvent(new CustomEvent('swarm-ripple', {
            detail: { x: event.clientX, y: event.clientY }
        }));
    });

    // ── Pop-up ──

    card.addEventListener('click', function (event) {
        const tag = event.target.closest('button.skill-tag');
        if (!tag) {
            return;
        }
        if (tag === openTag && !closing) {
            closePopover();              // clicking the open tag again closes it
        } else {
            show(tag);
        }
    });

    popover.addEventListener('toggle', function (event) {
        if (event.newState === 'closed' && openTag) {
            openTag.setAttribute('aria-expanded', 'false');
            openTag = null;
        }
    });

    // Close on a click anywhere outside the pop-up and the tags.
    document.addEventListener('pointerdown', function (event) {
        if (isOpen() && !popover.contains(event.target) && !event.target.closest('button.skill-tag')) {
            closePopover();
        }
    }, true);

    document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape' && isOpen() && openTag) {
            const tag = openTag;
            closePopover();
            tag.focus();
        }
    });

    // It sits next to the tag, so it closes when the page moves.
    window.addEventListener('scroll', function () {
        closePopover(true);
    }, { passive: true });
    window.addEventListener('resize', function () {
        closePopover(true);
    });

    // Choosing a project: close this pop-up; project-dialog.js opens the project.
    list.addEventListener('click', function (event) {
        if (event.target.closest('[data-open-project]')) {
            closePopover(true);
        }
    });

    function show(tag) {
        const projectIds = skills.usedIn[tag.dataset.skill] || [];
        title.textContent = skills.usedInLabel + ' ' + projectIds.length + (projectIds.length === 1 ? ' project' : ' projects');
        list.replaceChildren();
        for (const projectId of projectIds) {
            const project = projects[projectId];
            if (project) {
                list.appendChild(projectItem(projectId, project));
            }
        }

        if (openTag) {
            openTag.setAttribute('aria-expanded', 'false');
        }
        openTag = tag;
        tag.setAttribute('aria-expanded', 'true');
        const wasOpen = isOpen() && !closing;
        if (!popover.matches(':popover-open')) {
            popover.showPopover();
        }
        place(tag);
        blobOut(tag, wasOpen);
    }

    function isOpen() {
        return popover.matches(':popover-open');
    }

    /* Animated unless `now` is true (or the visitor asks for less motion). */
    function closePopover(now) {
        if (!isOpen()) {
            return;
        }
        if (now || calm || !openTag) {
            stopBlob();
            resetBlob();
            popover.hidePopover();
            return;
        }
        blobIn();
    }

    // ── The blob ──

    let stopBlob = function () {};
    let closing = false;
    let wide = 1;
    let wideSpeed = 0;
    let tall = 1;
    let tallSpeed = 0;
    let cornerRadius = 14;
    let roundest = 14;

    /* Grow out of the tag. If it was already open (another tag clicked),
       just give it a small squish from its new spot. */
    function blobOut(tag, wasOpen) {
        if (calm) {
            return;
        }
        stopBlob();
        closing = false;
        popover.style.borderRadius = '';
        cornerRadius = parseFloat(getComputedStyle(popover).borderTopLeftRadius) || 14;
        roundest = Math.min(popover.offsetWidth, popover.offsetHeight) / 2;

        // Grow from the tag's centre (as seen from the pop-up).
        const tagBox = tag.getBoundingClientRect();
        const originX = tagBox.left + tagBox.width / 2 - parseFloat(popover.style.left);
        const originY = (tagBox.top + tagBox.height / 2) - parseFloat(popover.style.top);
        popover.style.transformOrigin = originX.toFixed(1) + 'px ' + originY.toFixed(1) + 'px';

        if (wasOpen) {
            wide = 0.9;
            tall = 0.85;
        } else {
            wide = BLOB_START_X;
            tall = BLOB_START_Y;
        }
        wideSpeed = 0;
        tallSpeed = 0;
        drawBlob();
        stopBlob = animate(function (seconds) {
            [wide, wideSpeed] = spring(wide, wideSpeed, 1, BLOB_WIDE, seconds);
            [tall, tallSpeed] = spring(tall, tallSpeed, 1, BLOB_TALL, seconds);
            drawBlob();
            if (isSettled(wide, wideSpeed, 1) && isSettled(tall, tallSpeed, 1)) {
                resetBlob();
                return false;
            }
            return true;
        });
    }

    /* Shrink back into the tag, then hide. */
    function blobIn() {
        stopBlob();
        closing = true;
        stopBlob = animate(function (seconds) {
            [wide, wideSpeed] = spring(wide, wideSpeed, BLOB_START_X, BLOB_CLOSE, seconds);
            [tall, tallSpeed] = spring(tall, tallSpeed, BLOB_START_Y, BLOB_CLOSE, seconds);
            drawBlob();
            if (tall < BLOB_START_Y + 0.1) {
                closing = false;
                resetBlob();
                popover.hidePopover();
                return false;
            }
            return true;
        });
    }

    function drawBlob() {
        // Corners start fully round and sharpen as it reaches full height.
        const roundness = Math.min(1, Math.max(0, (1 - tall) / 0.8));
        popover.style.borderRadius = (cornerRadius + (roundest - cornerRadius) * roundness).toFixed(1) + 'px';
        popover.style.transform = 'scale(' + wide.toFixed(4) + ', ' + tall.toFixed(4) + ')';
        // The text fades in once there's room for it.
        const contentOpacity = Math.min(1, Math.max(0, (Math.min(wide, tall) - 0.55) / 0.35));
        popover.style.setProperty('--blob-content', contentOpacity.toFixed(3));
    }

    function resetBlob() {
        popover.style.transform = '';
        popover.style.borderRadius = '';
        popover.style.removeProperty('--blob-content');
        wide = 1;
        tall = 1;
        wideSpeed = 0;
        tallSpeed = 0;
    }

    /* Below the tag, centred on it; above it if there isn't room below. */
    function place(tag) {
        const tagBox = tag.getBoundingClientRect();
        const width = popover.offsetWidth;
        const height = popover.offsetHeight;
        let left = tagBox.left + tagBox.width / 2 - width / 2;
        left = Math.max(EDGE, Math.min(window.innerWidth - width - EDGE, left));
        let top = tagBox.bottom + GAP;
        if (top + height > window.innerHeight - EDGE) {
            top = Math.max(EDGE, tagBox.top - GAP - height);
        }
        popover.style.left = Math.round(left) + 'px';
        popover.style.top = Math.round(top) + 'px';
    }
}

function projectItem(projectId, project) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'skill-popover-project';
    button.dataset.openProject = '';
    button.dataset.projectId = projectId;

    const thumbnail = document.createElement('img');
    thumbnail.className = 'skill-popover-thumb';
    thumbnail.src = project.images[0] ? project.images[0].thumbnail : '';
    thumbnail.alt = '';
    thumbnail.loading = 'lazy';

    const text = document.createElement('span');
    const name = document.createElement('span');
    name.className = 'skill-popover-name';
    name.textContent = project.title;
    const meta = document.createElement('span');
    meta.className = 'skill-popover-meta';
    meta.textContent = project.type + ' · ' + project.year;
    text.append(name, meta);

    button.append(thumbnail, text);
    item.appendChild(button);
    return item;
}

/* Springy tag: swells under the mouse and leans toward it, lifts when
   pressed, and wobbles when let go. */
function makeSpringy(tag) {
    let scale = 1;
    let scaleSpeed = 0;
    let scaleTarget = 1;
    let wobble = 0;
    let wobbleSpeed = 0;
    let lean = 0;
    let leanSpeed = 0;
    let leanTarget = 0;
    let hovered = false;
    let running = false;

    function draw() {
        const width = scale * (1 + wobble);
        const height = scale * (1 - wobble * 0.6);    // stretched wide = a little flatter
        tag.style.transform = 'translateX(' + lean.toFixed(2) + 'px) scale(' + width.toFixed(4) + ', ' + height.toFixed(4) + ')';
    }

    function wake() {
        if (running) {
            return;
        }
        running = true;
        animate(function (seconds) {
            [scale, scaleSpeed] = spring(scale, scaleSpeed, scaleTarget, TAG_SCALE, seconds);
            [wobble, wobbleSpeed] = spring(wobble, wobbleSpeed, 0, TAG_WOBBLE, seconds);
            [lean, leanSpeed] = spring(lean, leanSpeed, leanTarget, TAG_LEAN, seconds);
            draw();
            const settled = isSettled(scale, scaleSpeed, scaleTarget) && isSettled(wobble, wobbleSpeed, 0) &&
                Math.abs(lean - leanTarget) < 0.01 && Math.abs(leanSpeed) < 0.05;
            if (settled) {
                running = false;
                if (scaleTarget === 1 && leanTarget === 0) {
                    tag.style.transform = '';
                }
                return false;
            }
            return true;
        });
    }

    function letGo() {
        if (scaleTarget !== PRESSED_SCALE) {
            return;
        }
        scaleTarget = hovered ? HOVER_SCALE : 1;
        wobbleSpeed += WOBBLE_KICK;
        wake();
    }

    tag.addEventListener('pointerenter', function (event) {
        if (event.pointerType !== 'mouse') {
            return;
        }
        hovered = true;
        scaleTarget = HOVER_SCALE;
        wake();
    });

    tag.addEventListener('pointermove', function (event) {
        if (event.pointerType !== 'mouse') {
            return;
        }
        const box = tag.getBoundingClientRect();
        const fromCentre = (event.clientX - (box.left + box.width / 2)) / (box.width / 2);
        leanTarget = Math.max(-1, Math.min(1, fromCentre)) * MAX_LEAN;
        wake();
    });

    tag.addEventListener('pointerleave', function () {
        hovered = false;
        leanTarget = 0;
        if (scaleTarget === PRESSED_SCALE) {
            letGo();
        } else {
            scaleTarget = 1;
        }
        wake();
    });

    tag.addEventListener('pointerdown', function () {
        scaleTarget = PRESSED_SCALE;
        wake();
    });
    tag.addEventListener('pointerup', letGo);
    tag.addEventListener('pointercancel', letGo);

    // Keyboard (Enter or Space): just the wobble.
    tag.addEventListener('click', function (event) {
        if (event.detail === 0) {
            wobbleSpeed += WOBBLE_KICK;
            wake();
        }
    });
}
