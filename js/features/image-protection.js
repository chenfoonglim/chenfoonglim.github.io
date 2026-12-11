/* ============================================================
   image-protection.js: blocks right-click "Save image" and
   dragging images to the desktop. This only discourages casual
   copying; anyone determined can still get the files.
   ============================================================ */

// Places that are mostly picture: a right-click or a long press anywhere in
// them (not just exactly on the image) gets no menu. On phones the long-press
// "Save image" menu comes through this same contextmenu event (Android), or
// is turned off in CSS with -webkit-touch-callout (iPhone, base.css).
const PICTURE_AREAS = 'img, .hero-photo, .project-card, .project-dialog-gallery, .lightbox';

export function initImageProtection() {
    document.addEventListener('contextmenu', function (event) {
        if (event.target instanceof Element && event.target.closest(PICTURE_AREAS)) {
            event.preventDefault();
        }
    });

    document.addEventListener('dragstart', function (event) {
        if (event.target instanceof Element && event.target.closest(PICTURE_AREAS)) {
            event.preventDefault();
        }
    });
}
