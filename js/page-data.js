/* ============================================================
   page-data.js: reads the JSON that build.py puts in the page
   inside <script type="application/json" id="page-data">.
   ============================================================ */

export function readPageData() {
    const dataElement = document.getElementById('page-data');
    if (!dataElement) {
        console.error('page-data.js: no #page-data element found. Was index.html built with build.py?');
        return { roles: [], projects: {}, contactForm: null };
    }
    return JSON.parse(dataElement.textContent);
}
