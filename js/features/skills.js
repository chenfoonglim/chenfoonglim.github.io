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
     wobble (stretch and squash) when let go. Their neighbours on
     the same line get nudged along, fading out down the row.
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
const TAG_PUSH = { stiffness: 300, damping: 16 };    // how neighbours follow a push (the lag makes the ripple)
const PUSH_PASSED_ON = 0.55;             // each tag along passes on about half the push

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
        for (const row of card.querySelectorAll('.skill-tag-list')) {
            makeSpringyRow(row);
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

/* A row of springy tags. Each tag swells under the mouse and leans toward
   it, lifts when pressed, and wobbles when let go; and as it grows or moves
   it nudges the tags beside it, which nudge theirs, each a little less and
   a moment later, so the motion ripples out along the row. Only tags on the
   same line push each other (a list can wrap onto several lines on phones). */
function makeSpringyRow(list) {
    const items = Array.from(list.querySelectorAll('.skill-tag')).map(function (tag) {
        return {
            tag: tag,
            width: 0,
            scale: 1, scaleSpeed: 0, scaleTarget: 1,
            wobble: 0, wobbleSpeed: 0,
            lean: 0, leanSpeed: 0, leanTarget: 0,
            pushRight: 0, pushRightSpeed: 0,      // nudged by the tags on its left
            pushLeft: 0, pushLeftSpeed: 0,        // nudged by the tags on its right
            hovered: false,
        };
    });
    let lines = [];
    let running = false;

    /* How far a tag's right edge has moved past where it rests (its own
       growth and lean, plus what pushed it from the left), and the same for
       its left edge. This is what it passes on to its neighbours. */
    function halfGrowth(item) {
        return item.width * (item.scale * (1 + item.wobble) - 1) / 2;
    }
    function rightEdgeShift(item) {
        return item.pushRight + item.lean + halfGrowth(item);
    }
    function leftEdgeShift(item) {
        return item.pushLeft + item.lean - halfGrowth(item);
    }

    function measure() {
        const byTop = new Map();
        for (const item of items) {
            item.width = item.tag.offsetWidth;
            const top = item.tag.offsetTop;
            if (!byTop.has(top)) {
                byTop.set(top, []);
            }
            byTop.get(top).push(item);
        }
        lines = Array.from(byTop.values());
    }

    function draw(item) {
        const width = item.scale * (1 + item.wobble);
        const height = item.scale * (1 - item.wobble * 0.6);     // stretched wide = a little flatter
        const shift = item.lean + item.pushRight + item.pushLeft;
        item.tag.style.transform = 'translateX(' + shift.toFixed(2) + 'px) scale(' + width.toFixed(4) + ', ' + height.toFixed(4) + ')';
    }

    function wake() {
        if (running) {
            return;
        }
        running = true;
        measure();
        animate(function (seconds) {
            for (const item of items) {
                [item.scale, item.scaleSpeed] = spring(item.scale, item.scaleSpeed, item.scaleTarget, TAG_SCALE, seconds);
                [item.wobble, item.wobbleSpeed] = spring(item.wobble, item.wobbleSpeed, 0, TAG_WOBBLE, seconds);
                [item.lean, item.leanSpeed] = spring(item.lean, item.leanSpeed, item.leanTarget, TAG_LEAN, seconds);
            }
            for (const line of lines) {
                for (let i = 0; i < line.length; i++) {
                    const item = line[i];
                    const fromLeft = i > 0 ? rightEdgeShift(line[i - 1]) * PUSH_PASSED_ON : 0;
                    const fromRight = i < line.length - 1 ? leftEdgeShift(line[i + 1]) * PUSH_PASSED_ON : 0;
                    [item.pushRight, item.pushRightSpeed] = spring(item.pushRight, item.pushRightSpeed, fromLeft, TAG_PUSH, seconds);
                    [item.pushLeft, item.pushLeftSpeed] = spring(item.pushLeft, item.pushLeftSpeed, fromRight, TAG_PUSH, seconds);
                }
            }

            let settled = true;
            for (const item of items) {
                draw(item);
                if (!isSettled(item.scale, item.scaleSpeed, item.scaleTarget) || !isSettled(item.wobble, item.wobbleSpeed, 0) ||
                    Math.abs(item.lean - item.leanTarget) > 0.01 || Math.abs(item.leanSpeed) > 0.05 ||
                    Math.abs(item.pushRight) > 0.01 || Math.abs(item.pushRightSpeed) > 0.05 ||
                    Math.abs(item.pushLeft) > 0.01 || Math.abs(item.pushLeftSpeed) > 0.05) {
                    settled = false;
                }
            }
            if (settled) {
                running = false;
                for (const item of items) {
                    if (item.scaleTarget === 1 && item.leanTarget === 0) {
                        item.tag.style.transform = '';
                    }
                }
                return false;
            }
            return true;
        });
    }

    for (const item of items) {
        const tag = item.tag;

        function letGo() {
            if (item.scaleTarget !== PRESSED_SCALE) {
                return;
            }
            item.scaleTarget = item.hovered ? HOVER_SCALE : 1;
            item.wobbleSpeed += WOBBLE_KICK;
            wake();
        }

        tag.addEventListener('pointerenter', function (event) {
            if (event.pointerType !== 'mouse') {
                return;
            }
            item.hovered = true;
            item.scaleTarget = HOVER_SCALE;
            wake();
        });

        tag.addEventListener('pointermove', function (event) {
            if (event.pointerType !== 'mouse') {
                return;
            }
            const box = tag.getBoundingClientRect();
            const fromCentre = (event.clientX - (box.left + box.width / 2)) / (box.width / 2);
            item.leanTarget = Math.max(-1, Math.min(1, fromCentre)) * MAX_LEAN;
            wake();
        });

        tag.addEventListener('pointerleave', function () {
            item.hovered = false;
            item.leanTarget = 0;
            if (item.scaleTarget === PRESSED_SCALE) {
                letGo();
            } else {
                item.scaleTarget = 1;
            }
            wake();
        });

        tag.addEventListener('pointerdown', function () {
            item.scaleTarget = PRESSED_SCALE;
            wake();
        });
        tag.addEventListener('pointerup', letGo);
        tag.addEventListener('pointercancel', letGo);

        // Keyboard (Enter or Space): just the wobble.
        tag.addEventListener('click', function (event) {
            if (event.detail === 0) {
                item.wobbleSpeed += WOBBLE_KICK;
                wake();
            }
        });
    }
}
