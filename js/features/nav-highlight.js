/* ============================================================
   nav-highlight.js: highlights the nav link for the section the
   visitor is currently looking at (adds .is-active).
   ============================================================ */

// A section counts as "current" a little before its top reaches the
// top of the screen, so the highlight changes as the title comes into view.
const OFFSET_PIXELS = 100;

export function initNavHighlight() {
    const links = document.querySelectorAll('.nav-link');

    function updateActiveLink() {
        const scrollPosition = window.scrollY;

        for (const link of links) {
            const sectionId = link.getAttribute('href').slice(1);   // "#portfolio" -> "portfolio"
            const section = document.getElementById(sectionId);
            if (!section) {
                continue;
            }

            const sectionTop = section.offsetTop - OFFSET_PIXELS;
            const sectionBottom = section.offsetTop + section.offsetHeight - OFFSET_PIXELS;
            const isCurrent = scrollPosition >= sectionTop && scrollPosition < sectionBottom;

            link.classList.toggle('is-active', isCurrent);
        }
    }

    window.addEventListener('scroll', updateActiveLink, { passive: true });
    window.addEventListener('load', updateActiveLink);
    updateActiveLink();
}
