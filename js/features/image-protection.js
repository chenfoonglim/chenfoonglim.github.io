/* ============================================================
   image-protection.js: blocks right-click "Save image" and
   dragging images to the desktop. This only discourages casual
   copying; anyone determined can still get the files.
   ============================================================ */

export function initImageProtection() {
    document.addEventListener('contextmenu', function (event) {
        if (event.target.tagName === 'IMG') {
            event.preventDefault();
        }
    });

    document.addEventListener('dragstart', function (event) {
        if (event.target.tagName === 'IMG') {
            event.preventDefault();
        }
    });
}
