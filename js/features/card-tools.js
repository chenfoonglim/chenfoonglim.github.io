/* ============================================================
   card-tools.js: the row of tool tags on each project card.

   When a card's tools don't fit on one line, the row scrolls
   sideways. This marks which side has tags hidden past the edge
   (.is-cut-left / .is-cut-right), and the CSS fades only that side,
   so a row that fits, or the start of a row, is never faded.
   ============================================================ */

export function initCardTools() {
    const rows = document.querySelectorAll('.project-card-tools');

    function update(row) {
        const hiddenRight = row.scrollWidth - row.clientWidth - row.scrollLeft;
        row.classList.toggle('is-cut-left', row.scrollLeft > 1);
        row.classList.toggle('is-cut-right', hiddenRight > 1);
    }

    // Rows in the hidden tab have no size until shown; the observer catches that too.
    const sizeWatcher = new ResizeObserver(function (entries) {
        for (const entry of entries) {
            update(entry.target);
        }
    });

    for (const row of rows) {
        row.addEventListener('scroll', function () {
            update(row);
        }, { passive: true });
        sizeWatcher.observe(row);
        update(row);
    }
}
