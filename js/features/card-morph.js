/* ============================================================
   card-morph.js: a project card grows into the project dialog when
   it's clicked, and shrinks back into the card when the dialog closes.

   The whole card turns into the dialog, photo included:
     - the dialog's box starts exactly over the card and grows to its
       own place and size. The box really changes size (it isn't
       squeezed), so its corners, rim and shadow stay right
     - a copy of the card sits inside the box and fades out as it grows
     - the dialog's contents grow with the box and fade in
     - the card's photo travels to its place at the start of the
       dialog's image strip, so it never disappears on the way. The rest
       of the strip stays at its right side and the text below it, so
       the photo never covers them
   The real card is hidden meanwhile, as if it had been picked up.

   Everything follows one spring with no overshoot, so all the parts
   arrive together, and closing halfway through opening just turns
   round.

   Used by project-dialog.js. Nothing moves for visitors who ask for
   reduced motion.
   ============================================================ */

import { spring, animate } from './springs.js';

// Damping of 2 * sqrt(stiffness) is the point where a spring stops overshooting.
const OPEN = { stiffness: 190, damping: 27.6 };
const CLOSE = { stiffness: 260, damping: 32.2 };

// When each part fades, as [from, to] along the way from card (0) to dialog (1).
const CARD_OUT = [0.04, 0.42];
const IMAGES_IN = [0.08, 0.5];        // the rest of the image strip
const TEXT_IN = [0.34, 0.8];
const BUTTON_IN = [0.7, 1];
const FILL_IN = [0, 0.4];             // the dialog's darker glass
const EDGE_FADE = [0, 0.16];          // cards half faded out at the edge of the strip

const DONE = 0.0025;                  // close enough to the end to stop

/* dialog: the <dialog>. panel: the box inside it.
   Right after an update a browser can still have the old page or an old
   project-dialog.js cached next to this file, so this keeps working with
   both: no contents wrapper means no motion, and open() accepts any part
   of a card. */
export function createCardMorph(dialog, panel) {
    const contents = panel.querySelector('.project-dialog-content');
    const gallery = panel.querySelector('.project-dialog-gallery');
    const text = panel.querySelector('.project-dialog-body');
    const closeButton = panel.querySelector('.project-dialog-close');
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

    let card = null;             // the card the dialog came from
    let progress = 0;            // 0 = the card, 1 = the dialog
    let speed = 0;
    let target = 0;
    let stop = null;
    let whenClosed = null;
    let scene = null;            // everything measured and built for the motion

    /* ── Measuring ── */

    function boxOf(element) {
        const box = element.getBoundingClientRect();
        return { left: box.left, top: box.top, width: box.width, height: box.height };
    }

    function overlap(a, b) {
        const left = Math.max(a.left, b.left);
        const top = Math.max(a.top, b.top);
        return {
            left: left,
            top: top,
            width: Math.max(Math.min(a.left + a.width, b.left + b.width) - left, 0),
            height: Math.max(Math.min(a.top + a.height, b.top + b.height) - top, 0),
        };
    }

    /* The strip without its edges, where cards are more than slightly faded
       (strip-fade.js masks the cards there; on phones it doesn't). */
    function clearPartOf(strip) {
        const box = boxOf(strip);
        const edge = card.style.maskImage || card.style.webkitMaskImage ? 45 : 0;
        return { left: box.left + edge, top: box.top, width: box.width - edge * 2, height: box.height };
    }

    function relativeTo(box, origin) {
        return { left: box.left - origin.left, top: box.top - origin.top, width: box.width, height: box.height };
    }

    /* Where the photo is at both ends: the window it shows through (crop)
       and the whole picture behind that window (picture). Null when it
       can't travel: not loaded, or its place in the dialog is scrolled
       out of sight. */
    function measurePhoto(from, to) {
        const photo = card.querySelector('.project-card-image');
        const slot = gallery.querySelector('.project-dialog-image-button');
        if (!photo || !photo.naturalWidth || !slot) {
            return null;
        }

        const photoBox = boxOf(photo);
        // The photo runs on under the card's sheet. Only the part behind the
        // sheet's round corners comes along: the sheet turns see-through as it
        // fades, and any more would show through it as a band.
        const sheet = card.querySelector('.project-card-body');
        const visible = overlap(photoBox, from);
        visible.height = Math.min(visible.height, boxOf(sheet).top + radiusOf(sheet) - visible.top);
        const ratio = photo.naturalWidth / photo.naturalHeight;
        const pictureWidth = Math.max(photoBox.width, photoBox.height * ratio);    // object-fit: cover
        const slotBox = boxOf(slot);
        const slotCrop = overlap(overlap(slotBox, boxOf(gallery)), to);
        if (slotCrop.width < slotBox.width * 0.3 || slotCrop.height < slotBox.height * 0.3) {
            return null;
        }

        return {
            source: photo.currentSrc || photo.src,
            ratio: ratio,
            slot: slot,
            fromCrop: relativeTo(visible, from),
            toCrop: relativeTo(slotCrop, to),
            fromPicture: {
                left: photoBox.left + (photoBox.width - pictureWidth) / 2 - from.left,
                top: photoBox.top - from.top,
                width: pictureWidth,
            },
            toPicture: { left: slotBox.left - to.left, top: slotBox.top - to.top, width: slotBox.width },
            fromRadius: radiusOf(card),
            toRadius: radiusOf(slot),
        };
    }

    function radiusOf(element) {
        return parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0;
    }

    /* ── Setting up and clearing away ── */

    /* Call with the dialog open at its full size and nothing moved yet. */
    function setScene() {
        const from = boxOf(card);
        const to = boxOf(panel);
        const scrolled = panel.scrollTop;
        const photo = measurePhoto(from, to);

        const ghost = card.cloneNode(true);
        ghost.classList.add('project-card-ghost');
        ghost.setAttribute('aria-hidden', 'true');
        ghost.inert = true;
        for (const property of ['translate', 'visibility', 'opacity', 'mask-image', '-webkit-mask-image']) {
            ghost.style.removeProperty(property);
        }
        ghost.style.width = from.width + 'px';
        ghost.style.height = from.height + 'px';
        for (const image of ghost.querySelectorAll('img')) {
            image.loading = 'eager';
        }

        let flyer = null;
        let picture = null;
        if (photo) {
            flyer = document.createElement('div');
            flyer.className = 'project-photo-flyer';
            flyer.setAttribute('aria-hidden', 'true');
            picture = document.createElement('img');
            picture.src = photo.source;
            picture.alt = '';
            picture.style.width = photo.toPicture.width + 'px';
            picture.style.height = photo.toPicture.width / photo.ratio + 'px';
            flyer.appendChild(picture);
            ghost.querySelector('.project-card-image').style.visibility = 'hidden';
            photo.slot.style.visibility = 'hidden';
        }

        // The dialog keeps its full size while the panel inside it changes,
        // and the contents keep their full layout (nothing rewraps).
        dialog.style.width = to.width + 'px';
        dialog.style.height = to.height + 'px';
        contents.style.width = contents.offsetWidth + 'px';
        dialog.classList.add('is-moving');
        panel.scrollTop = 0;

        if (flyer) {
            panel.appendChild(flyer);
        }
        panel.appendChild(ghost);

        const strip = card.closest('.project-strip');
        const isCutOff = Boolean(strip) && overlap(from, clearPartOf(strip)).width < from.width - 1;
        if (!isCutOff) {
            card.style.visibility = 'hidden';
        }

        scene = {
            from: from, to: to, scrolled: scrolled, photo: photo,
            ghost: ghost, flyer: flyer, picture: picture, isCutOff: isCutOff,
        };
    }

    function clearScene() {
        if (!scene) {
            return;
        }
        scene.ghost.remove();
        if (scene.flyer) {
            scene.flyer.remove();
            scene.photo.slot.style.removeProperty('visibility');
        }
        dialog.classList.remove('is-moving');
        for (const property of ['width', 'height']) {
            dialog.style.removeProperty(property);
        }
        for (const property of ['width', 'height', 'transform', 'opacity', '--pane']) {
            panel.style.removeProperty(property);
        }
        for (const element of [contents, gallery, text, closeButton]) {
            for (const property of ['width', 'transform', 'opacity']) {
                element.style.removeProperty(property);
            }
        }
        panel.scrollTop = scene.scrolled;
        scene = null;
    }

    function showCard() {
        if (card) {
            card.style.removeProperty('visibility');
            card.style.removeProperty('opacity');
        }
    }

    /* ── Drawing one moment of the motion ── */

    function between(a, b) {
        return a + (b - a) * progress;
    }

    function fade(range) {
        const part = Math.min(Math.max((progress - range[0]) / (range[1] - range[0]), 0), 1);
        return part * part * (3 - 2 * part);         // eases in and out
    }

    function draw() {
        const { from, to, photo, ghost, flyer, picture } = scene;
        const width = between(from.width, to.width);
        const height = between(from.height, to.height);
        const cardScale = width / from.width;        // both layers always fill the box's width
        const contentsScale = width / to.width;

        panel.style.width = width.toFixed(2) + 'px';
        panel.style.height = height.toFixed(2) + 'px';
        panel.style.transform = 'translate(' + between(from.left - to.left, 0).toFixed(2) + 'px, ' +
            between(from.top - to.top, 0).toFixed(2) + 'px)';
        panel.style.setProperty('--pane', fade(FILL_IN).toFixed(3));

        // Its bottom edge stays on the box's, with the tools and year above it.
        ghost.style.height = Math.max(from.height, height / cardScale).toFixed(2) + 'px';
        ghost.style.transform = 'scale(' + cardScale.toFixed(4) + ')';
        ghost.style.opacity = (1 - fade(CARD_OUT)).toFixed(3);

        contents.style.transform = 'translateY(' + (-scene.scrolled * contentsScale).toFixed(2) + 'px) scale(' + contentsScale.toFixed(4) + ')';
        gallery.style.opacity = fade(IMAGES_IN).toFixed(3);
        text.style.opacity = fade(TEXT_IN).toFixed(3);
        closeButton.style.transform = 'translateY(' + -scene.scrolled + 'px)';
        closeButton.style.opacity = fade(BUTTON_IN).toFixed(3);

        if (scene.isCutOff) {
            // Half faded out at the strip's edge: the box can't start out looking
            // like that, so the two swap over with a quick fade.
            panel.style.opacity = fade(EDGE_FADE).toFixed(3);
            card.style.opacity = (1 - fade(EDGE_FADE)).toFixed(3);
        }

        if (flyer) {
            // Each end moves with its own layer, so the photo stays lined up
            // with the card at the start and with the contents at the end.
            const mix = function (a, b) { return between(a * cardScale, b * contentsScale); };
            const crop = {};
            for (const side of ['left', 'top', 'width', 'height']) {
                crop[side] = mix(photo.fromCrop[side], photo.toCrop[side]);
            }
            flyer.style.width = crop.width.toFixed(2) + 'px';
            flyer.style.height = crop.height.toFixed(2) + 'px';
            flyer.style.transform = 'translate(' + crop.left.toFixed(2) + 'px, ' + crop.top.toFixed(2) + 'px)';
            // The rest of the strip keeps to the photo's right and the text below it.
            const right = crop.left + crop.width - (photo.toCrop.left + photo.toCrop.width) * contentsScale;
            const below = crop.top + crop.height - (photo.toCrop.top + photo.toCrop.height) * contentsScale;
            gallery.style.transform = 'translateX(' + (right / contentsScale).toFixed(2) + 'px)';
            text.style.transform = 'translateY(' + (below / contentsScale).toFixed(2) + 'px)';

            const top = mix(photo.fromRadius, photo.toRadius).toFixed(2) + 'px';
            const bottom = mix(0, photo.toRadius).toFixed(2) + 'px';
            flyer.style.borderRadius = top + ' ' + top + ' ' + bottom + ' ' + bottom;

            const scale = mix(photo.fromPicture.width, photo.toPicture.width) / photo.toPicture.width;
            picture.style.transform = 'translate(' +
                (mix(photo.fromPicture.left, photo.toPicture.left) - crop.left).toFixed(2) + 'px, ' +
                (mix(photo.fromPicture.top, photo.toPicture.top) - crop.top).toFixed(2) + 'px) ' +
                'scale(' + scale.toFixed(4) + ')';
        }
    }

    function run() {
        if (stop) {
            return;
        }
        stop = animate(function (seconds) {
            [progress, speed] = spring(progress, speed, target, target === 1 ? OPEN : CLOSE, seconds);
            const isDone = Math.abs(target - progress) < DONE && Math.abs(speed) < 0.1;
            if (isDone) {
                stop = null;
                progress = target;
                if (target === 1) {
                    clearScene();
                } else {
                    finishClose();
                }
                return false;
            }
            draw();
            return true;
        });
    }

    function finishClose() {
        const done = whenClosed;
        whenClosed = null;
        showCard();              // before closing, so the browser can put the focus back on it
        done();
        clearScene();
        dialog.classList.remove('is-morphing', 'is-closing');
        card = null;
    }

    /* ── Used by project-dialog.js ── */

    /* Open the dialog (already filled in) out of this card.
       showDialog() is called first so the dialog has its final size. */
    function open(fromCard, showDialog) {
        if (calm.matches || !fromCard || !contents) {
            showDialog();
            return;
        }
        card = fromCard.closest('.project-card');
        dialog.classList.add('is-morphing');
        showDialog();
        progress = 0;
        speed = 0;
        target = 1;
        setScene();
        draw();
        run();
    }

    /* Shrink back into the card, then really close. Returns false when
       there's nothing to shrink back into (close straight away). */
    function close(reallyClose) {
        if (!card || calm.matches || !card.isConnected || card.offsetParent === null) {
            return false;
        }
        if (whenClosed) {
            return true;             // already closing
        }
        whenClosed = reallyClose;
        dialog.classList.add('is-closing');
        target = 0;
        if (!scene) {
            progress = 1;
            speed = 0;
            setScene();              // measured again: the page or the dialog may have changed
            draw();
        }
        run();
        return true;
    }

    // However it ends up closed, put everything back.
    dialog.addEventListener('close', function () {
        if (dialog.open || !card) {
            return;                  // already tidied up (and perhaps opened again)
        }
        if (stop) {
            stop();
            stop = null;
        }
        whenClosed = null;
        showCard();
        clearScene();
        dialog.classList.remove('is-morphing', 'is-closing');
        card = null;
    });

    return { open: open, close: close };
}
