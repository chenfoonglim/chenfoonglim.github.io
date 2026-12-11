/* ============================================================
   card-morph.js: a project card's text sheet grows into the project
   dialog when the card is clicked, and shrinks back into the card
   when the dialog closes.

   How: the dialog is opened at its full size straight away, then
   squeezed (transform) to sit exactly over the card's sheet and
   sprung out to its own size and place. Position and size use two
   springs with slightly different settings, so it moves like jelly
   rather than a straight zoom. The corners change from the sheet's
   (rounded top, square bottom) to the dialog's along the way. The
   dialog's contents fade in once it's mostly open (squeezed text
   looks wrong), and the card's own sheet is hidden while the dialog
   is open, as if it had lifted out of the card.

   Used by project-dialog.js. Nothing moves for visitors who ask for
   reduced motion.
   ============================================================ */

import { spring, animate } from './springs.js';

// Opening is a little quicker than closing (stiffer springs, same bounce).
const OPEN_MOVE = { stiffness: 400, damping: 32 };     // where it is: settles quickly
const OPEN_GROW = { stiffness: 300, damping: 21 };     // how big it is: a little overshoot
const CLOSE_MOVE = { stiffness: 230, damping: 24 };
const CLOSE_GROW = { stiffness: 170, damping: 16 };
const CONTENT_FROM = 0.55;                       // contents start fading in at this point of the way...
const CONTENT_TO = 0.9;                          // ...and are fully shown here
const CLOSE_GAP = 0.02;                          // close counts as done this near the card

export function createCardMorph(dialog, panel) {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    const contents = Array.from(panel.children);

    let sheet = null;            // the card's sheet the dialog came from
    let move = 0;
    let moveSpeed = 0;
    let grow = 0;
    let growSpeed = 0;
    let target = 0;
    let stop = null;
    let whenClosed = null;
    let to = null;               // the dialog's own place and size, measured when it isn't squeezed

    /* The visible part of the card's sheet (it runs a little past the
       card's bottom, which the card cuts off). */
    function sheetBox() {
        const box = sheet.getBoundingClientRect();
        const card = sheet.closest('.project-card');
        const bottom = card ? Math.min(box.bottom, card.getBoundingClientRect().bottom) : box.bottom;
        return { left: box.left, top: box.top, width: box.width, height: bottom - box.top };
    }

    function radiusOf(element, corner) {
        return parseFloat(getComputedStyle(element)['border' + corner + 'Radius']) || 0;
    }

    function measurePanel() {
        const box = panel.getBoundingClientRect();
        to = { left: box.left, top: box.top, width: box.width, height: box.height };
    }

    function draw() {
        const from = sheetBox();
        const x = from.left + (to.left - from.left) * move;
        const y = from.top + (to.top - from.top) * move;
        const width = Math.max(from.width + (to.width - from.width) * grow, 1);
        const height = Math.max(from.height + (to.height - from.height) * grow, 1);
        const scaleX = width / to.width;
        const scaleY = height / to.height;

        panel.style.transformOrigin = '0 0';
        panel.style.transform = 'translate(' + (x - to.left).toFixed(2) + 'px, ' + (y - to.top).toFixed(2) + 'px) ' +
            'scale(' + scaleX.toFixed(4) + ', ' + scaleY.toFixed(4) + ')';

        // Corners: the sheet's (rounded top, square bottom) to the dialog's,
        // undoing the squeeze so they stay round.
        const progress = Math.min(Math.max(grow, 0), 1);
        const top = sheetRadius + (panelRadius - sheetRadius) * progress;
        const bottom = panelRadius * progress;
        const across = function (r) { return (r / scaleX).toFixed(2) + 'px'; };
        const down = function (r) { return (r / scaleY).toFixed(2) + 'px'; };
        panel.style.borderRadius = across(top) + ' ' + across(top) + ' ' + across(bottom) + ' ' + across(bottom) +
            ' / ' + down(top) + ' ' + down(top) + ' ' + down(bottom) + ' ' + down(bottom);

        const shown = Math.min(Math.max((move - CONTENT_FROM) / (CONTENT_TO - CONTENT_FROM), 0), 1);
        for (const child of contents) {
            child.style.opacity = shown.toFixed(3);
        }
    }

    let sheetRadius = 0;
    let panelRadius = 0;

    function clearStyles() {
        panel.style.removeProperty('transform');
        panel.style.removeProperty('transform-origin');
        panel.style.removeProperty('border-radius');
        for (const child of contents) {
            child.style.removeProperty('opacity');
        }
    }

    function run() {
        if (stop) {
            return;
        }
        stop = animate(function (seconds) {
            const opening = target === 1;
            [move, moveSpeed] = spring(move, moveSpeed, target, opening ? OPEN_MOVE : CLOSE_MOVE, seconds);
            [grow, growSpeed] = spring(grow, growSpeed, target, opening ? OPEN_GROW : CLOSE_GROW, seconds);
            draw();

            const opened = target === 1 && Math.abs(1 - move) < 0.001 && Math.abs(moveSpeed) < 0.01 &&
                Math.abs(1 - grow) < 0.001 && Math.abs(growSpeed) < 0.01;
            const closed = target === 0 && move < CLOSE_GAP && grow < CLOSE_GAP + 0.03;
            if (opened || closed) {
                stop = null;
                if (opened) {
                    clearStyles();
                } else {
                    finishClose();
                }
                return false;
            }
            return true;
        });
    }

    function finishClose() {
        const done = whenClosed;
        whenClosed = null;
        done();
    }

    /* Open the dialog (already filled in) out of this card's sheet.
       showDialog() is called first so the dialog has its final size. */
    function open(fromSheet, showDialog) {
        if (calm.matches || !fromSheet) {
            showDialog();
            return;
        }
        sheet = fromSheet;
        dialog.classList.add('is-morphing');
        showDialog();
        sheetRadius = radiusOf(sheet, 'TopLeft');
        panelRadius = radiusOf(panel, 'TopLeft');
        measurePanel();
        sheet.style.visibility = 'hidden';
        move = 0;
        moveSpeed = 0;
        grow = 0;
        growSpeed = 0;
        target = 1;
        draw();
        run();
    }

    /* Shrink back into the card, then really close. Returns false when
       there's nothing to morph back into (close straight away). */
    function close(reallyClose) {
        if (!sheet || calm.matches || !sheet.isConnected) {
            return false;
        }
        if (whenClosed) {
            return true;             // already closing
        }
        if (!stop) {
            panelRadius = radiusOf(panel, 'TopLeft');
            measurePanel();          // fully open, not squeezed: its real place (it may have scrolled or resized)
        }
        dialog.classList.add('is-closing');
        whenClosed = function () {
            reallyClose();
        };
        target = 0;
        run();
        return true;
    }

    // However it ends up closed, put everything back.
    dialog.addEventListener('close', function () {
        if (stop) {
            stop();
            stop = null;
        }
        whenClosed = null;
        clearStyles();
        dialog.classList.remove('is-morphing', 'is-closing');
        if (sheet) {
            sheet.style.removeProperty('visibility');
            sheet = null;
        }
    });

    return { open: open, close: close };
}
