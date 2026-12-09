/* ============================================================
   main.js: starts every feature on the page.
   Each feature lives in its own file in js/features/.
   ============================================================ */

import { readPageData } from './page-data.js';
import { initDotField } from './features/dot-field.js';
import { initNavHighlight } from './features/nav-highlight.js';
import { initRoleCycler } from './features/role-cycler.js';
import { initProjectTabs } from './features/project-tabs.js';
import { initLightbox } from './features/lightbox.js';
import { initProjectDialog } from './features/project-dialog.js';
import { initContactForm } from './features/contact-form.js';
import { initImageProtection } from './features/image-protection.js';

// Text the scripts need (roles, project details, form messages),
// written into the page by build.py from content/*.json.
const pageData = readPageData();

initDotField();
initNavHighlight();
initRoleCycler(pageData.roles);
initProjectTabs();
initLightbox();
initProjectDialog(pageData.projects);
initContactForm(pageData.contactForm);
initImageProtection();

// Kept for later, not switched on: glass edge refraction.
// To use it, add these two lines (see the file for details):
//   import { initGlassRefraction } from './extras/glass-refraction.js';
//   initGlassRefraction('.panel');
