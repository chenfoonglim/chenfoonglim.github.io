/* ============================================================
   copy-cv.js: the "Copy CV as plain text" button in the hero.

   Puts the plain-text CV (content/CV-LimChenFoong.txt, written into
   the page by build.py) on the clipboard, so a recruiter can paste
   it into an AI tool or a form. The label says "Copied" for a
   moment. If copying isn't allowed, the link just opens the text
   file in a new tab, which is also what happens without JavaScript.
   ============================================================ */

const SHOW_COPIED_FOR = 2500;            // ms

export function initCopyCv(cv) {
    const button = document.querySelector('.hero-copy-cv');
    if (!button || !cv || !navigator.clipboard) {
        return;                          // the plain link still works
    }
    const label = button.querySelector('.hero-copy-cv-label');
    const iconUse = button.querySelector('use');
    const spriteUrl = iconUse.getAttribute('href').split('#')[0];
    let resetTimer = 0;

    function show(text, iconName, isCopied) {
        label.textContent = text;
        iconUse.setAttribute('href', spriteUrl + '#' + iconName);
        button.classList.toggle('is-copied', isCopied);
    }

    button.addEventListener('click', function (event) {
        event.preventDefault();
        clearTimeout(resetTimer);
        navigator.clipboard.writeText(cv.text).then(function () {
            show(cv.copiedLabel, 'check', true);
            resetTimer = setTimeout(function () {
                show(cv.copyLabel, 'copy', false);
            }, SHOW_COPIED_FOR);
        }, function () {
            show(cv.copyFailedLabel, 'copy', false);
            window.open(button.href, '_blank', 'noopener');
            resetTimer = setTimeout(function () {
                show(cv.copyLabel, 'copy', false);
            }, SHOW_COPIED_FOR);
        });
    });
}
