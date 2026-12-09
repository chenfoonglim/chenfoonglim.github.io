/* ============================================================
   project-tabs.js: the "Dev Projects" / "Art Portfolio" buttons.
   Each button has data-track="software" (or "design") and shows
   the matching panel, data-track-panel="software".
   ============================================================ */

export function initProjectTabs() {
    const tabs = document.querySelectorAll('.project-tab');
    const panels = document.querySelectorAll('.project-panel');

    function showTrack(trackId) {
        for (const tab of tabs) {
            const isSelected = tab.dataset.track === trackId;
            tab.setAttribute('aria-pressed', String(isSelected));
        }
        for (const panel of panels) {
            panel.hidden = panel.dataset.trackPanel !== trackId;
        }
    }

    for (const tab of tabs) {
        tab.addEventListener('click', function () {
            showTrack(tab.dataset.track);
        });
    }
}
