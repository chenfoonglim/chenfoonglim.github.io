/* ============================================================
   centred-card.js: on phones (and other touch screens without
   hover), the project card in the middle of the strip plays the
   same animation as a hovered card on desktop: it lifts, its text
   sheet rises, the photo zooms and the rim glows. As the strip is
   swiped, the selection moves to whichever card is nearest the middle.

   It adds .is-centred; portfolio.css styles it like :hover.
   ============================================================ */

export function initCentredCard() {
    const touchScreen = window.matchMedia('(hover: none), (max-width: 600px)');
    const strips = document.querySelectorAll('.project-strip');
    let isQueued = false;

    function pickCards() {
        isQueued = false;
        for (const strip of strips) {
            const cards = strip.querySelectorAll('.project-card');
            const panel = strip.closest('.project-panel');
            let chosen = null;
            if (touchScreen.matches && !(panel && panel.hidden)) {
                const stripBox = strip.getBoundingClientRect();
                const middle = stripBox.left + stripBox.width / 2;
                let closest = Infinity;
                for (const card of cards) {
                    const box = card.getBoundingClientRect();
                    const distance = Math.abs(box.left + box.width / 2 - middle);
                    if (distance < closest) {
                        closest = distance;
                        chosen = card;
                    }
                }
            }
            for (const card of cards) {
                card.classList.toggle('is-centred', card === chosen);
            }
        }
    }

    function queue() {
        if (!isQueued) {
            isQueued = true;
            requestAnimationFrame(pickCards);
        }
    }

    for (const strip of strips) {
        strip.addEventListener('scroll', queue, { passive: true });
    }
    window.addEventListener('resize', queue);
    touchScreen.addEventListener('change', queue);
    // Switching Dev/Art shows another strip.
    for (const tab of document.querySelectorAll('.project-tab')) {
        tab.addEventListener('click', queue);
    }
    queue();
}
