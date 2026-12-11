/* ============================================================
   glass-light.js: the rim of each glass panel catches the light
   nearest the pointer, as if the pointer were a small lamp.

   It only sets two CSS variables on each panel, --light-x and
   --light-y (the pointer's position inside that panel). The rim
   itself is drawn by .panel::before in css/components/panel.css.
   Without a mouse (phones) the light stays at the top-left.
   ============================================================ */

export function initGlassLight(selector) {
    const hasMouse = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (!hasMouse) {
        return;
    }

    // Only panels on screen are updated, so scrolling a long page stays cheap.
    const visiblePanels = new Set();
    const visibilityWatcher = new IntersectionObserver(function (entries) {
        for (const entry of entries) {
            if (entry.isIntersecting) {
                visiblePanels.add(entry.target);
            } else {
                visiblePanels.delete(entry.target);
            }
        }
    });
    for (const panel of document.querySelectorAll(selector)) {
        visibilityWatcher.observe(panel);
    }

    let pointerX = 0;
    let pointerY = 0;
    let frameRequest = 0;

    function moveLights() {
        frameRequest = 0;
        for (const panel of visiblePanels) {
            const box = panel.getBoundingClientRect();
            panel.style.setProperty('--light-x', Math.round(pointerX - box.left) + 'px');
            panel.style.setProperty('--light-y', Math.round(pointerY - box.top) + 'px');
        }
    }

    function requestMove() {
        if (!frameRequest) {
            frameRequest = requestAnimationFrame(moveLights);
        }
    }

    window.addEventListener('pointermove', function (event) {
        pointerX = event.clientX;
        pointerY = event.clientY;
        requestMove();
    }, { passive: true });

    // Panels move under a still pointer while the page scrolls.
    window.addEventListener('scroll', requestMove, { passive: true });
}
