/* ============================================================
   lightbox.js: full-screen image viewer, opened by clicking an
   image in the project dialog.
   Images sit side by side in a scroll-snapping track, so phones
   can swipe; the arrow buttons and arrow keys scroll it too.
   Swiping down closes it (swipe-close.js).
   ============================================================ */

import { openDialog, setUpDialog } from './dialogs.js';
import { closeOnSwipeDown } from './swipe-close.js';

let lightbox = null;
let track = null;
let previousButton = null;
let nextButton = null;
let imageCount = 0;

export function initLightbox() {
    lightbox = document.getElementById('lightbox');
    track = document.getElementById('lightbox-track');
    previousButton = document.getElementById('lightbox-previous');
    nextButton = document.getElementById('lightbox-next');
    if (!lightbox || !track) {
        return;
    }

    setUpDialog(lightbox);
    closeOnSwipeDown(lightbox, track);

    previousButton.addEventListener('click', function () {
        showImage(currentImageIndex() - 1, true);
    });
    nextButton.addEventListener('click', function () {
        showImage(currentImageIndex() + 1, true);
    });

    // Keep the arrows right when the visitor swipes or scrolls by hand.
    track.addEventListener('scroll', updateArrowButtons, { passive: true });

    lightbox.addEventListener('keydown', function (event) {
        if (event.key === 'ArrowLeft') {
            showImage(currentImageIndex() - 1, true);
        }
        if (event.key === 'ArrowRight') {
            showImage(currentImageIndex() + 1, true);
        }
    });

    // Clicking the dark area around an image closes the viewer.
    lightbox.addEventListener('click', function (event) {
        const clickedBackground = event.target === lightbox || event.target.classList.contains('lightbox-slide');
        if (clickedBackground) {
            lightbox.close();
        }
    });
}

/* images: [{ large, alt }, ...] as written by build.py; startIndex: which one to show first */
export function openLightbox(images, startIndex) {
    track.innerHTML = '';
    for (const image of images) {
        const slide = document.createElement('div');
        slide.className = 'lightbox-slide';

        const img = document.createElement('img');
        img.src = image.large;
        img.alt = image.alt;

        slide.appendChild(img);
        track.appendChild(slide);
    }
    imageCount = images.length;
    lightbox.classList.toggle('has-one-image', imageCount === 1);

    openDialog(lightbox);
    showImage(startIndex, false);
}

function currentImageIndex() {
    return Math.round(track.scrollLeft / track.clientWidth);
}

function showImage(index, animate) {
    const lastIndex = imageCount - 1;
    const safeIndex = Math.max(0, Math.min(index, lastIndex));
    const left = safeIndex * track.clientWidth;

    if (animate) {
        track.scrollTo({ left: left, behavior: 'smooth' });
    } else {
        // Jump straight there when opening, without the smooth slide.
        track.style.scrollBehavior = 'auto';
        track.scrollLeft = left;
        track.style.scrollBehavior = '';
    }
    updateArrowButtons();
}

function updateArrowButtons() {
    const index = currentImageIndex();
    previousButton.disabled = index <= 0;
    nextButton.disabled = index >= imageCount - 1;
}
