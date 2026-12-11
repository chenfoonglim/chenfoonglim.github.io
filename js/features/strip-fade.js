/* ============================================================
   strip-fade.js: fades the project cards out at the left and right
   edges of the portfolio strip (tablet and up).

   Each card near an edge gets its own gradient mask, worked out from
   where it sits, so it dissolves into whatever is behind it (the
   particles, the darker section band). A mask on the strip itself
   would be simpler, but it would stop the cards' glass blur from
   working; a mask on the card itself doesn't.

   Cards well inside the strip get no mask, so their shadows show.
   ============================================================ */

const FADE_WIDTH = 80;                   // pixels, matches the strip's 5rem side padding

export function initStripFade() {
    const strips = document.querySelectorAll('.project-strip');
    const wideScreen = window.matchMedia('(min-width: 801px)');
    let isQueued = false;

    function fadeCards() {
        isQueued = false;
        for (const strip of strips) {
            const cards = strip.querySelectorAll('.project-card');
            if (!wideScreen.matches || strip.offsetParent === null) {
                for (const card of cards) {
                    card.style.maskImage = '';
                    card.style.webkitMaskImage = '';
                }
                continue;
            }

            const stripBox = strip.getBoundingClientRect();
            for (const card of cards) {
                const cardBox = card.getBoundingClientRect();
                const nearLeft = cardBox.left < stripBox.left + FADE_WIDTH;
                const nearRight = cardBox.right > stripBox.right - FADE_WIDTH;

                let mask = '';
                if (nearLeft || nearRight) {
                    // Positions of the strip's edges, measured from the card's left side.
                    const leftEdge = stripBox.left - cardBox.left;
                    const rightEdge = stripBox.right - cardBox.left;
                    mask = 'linear-gradient(to right, ' +
                        'transparent ' + leftEdge + 'px, ' +
                        'black ' + (leftEdge + FADE_WIDTH) + 'px, ' +
                        'black ' + (rightEdge - FADE_WIDTH) + 'px, ' +
                        'transparent ' + rightEdge + 'px)';
                }
                card.style.maskImage = mask;
                card.style.webkitMaskImage = mask;
            }
        }
    }

    function queueFade() {
        if (!isQueued) {
            isQueued = true;
            requestAnimationFrame(fadeCards);
        }
    }

    for (const strip of strips) {
        strip.addEventListener('scroll', queueFade, { passive: true });
    }
    window.addEventListener('resize', queueFade);
    wideScreen.addEventListener('change', queueFade);

    // Runs when a strip appears (tab switch) or changes size (images loading).
    if (window.ResizeObserver) {
        const observer = new ResizeObserver(queueFade);
        for (const strip of strips) {
            observer.observe(strip);
        }
    }
    queueFade();
}
