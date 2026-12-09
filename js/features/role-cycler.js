/* ============================================================
   role-cycler.js: rotates the role under the name in the hero
   ("Software Developer", "Creative Designer", ...).
   The roles come from content/profile.json > hero > roles.
   The slide animation is in css/sections/hero.css.
   ============================================================ */

const MILLISECONDS_PER_ROLE = 2800;

// Swap the text just after the 0.35s "leave" animation has finished.
const SWAP_DELAY_MILLISECONDS = 360;

export function initRoleCycler(roles) {
    const roleText = document.getElementById('hero-role-text');
    if (!roleText || roles.length < 2) {
        return;
    }

    // The page starts by showing roles[0] (build.py writes it into the HTML).
    let currentIndex = 0;

    function showNextRole() {
        currentIndex = (currentIndex + 1) % roles.length;

        roleText.classList.remove('is-entering');
        roleText.classList.add('is-leaving');

        setTimeout(function () {
            roleText.textContent = roles[currentIndex];
            roleText.classList.remove('is-leaving');
            roleText.classList.add('is-entering');
        }, SWAP_DELAY_MILLISECONDS);
    }

    setInterval(showNextRole, MILLISECONDS_PER_ROLE);
}
