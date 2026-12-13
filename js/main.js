/* ============================================================
   main.js: starts every feature on the page.
   Each feature lives in its own file in js/features/.
   ============================================================ */

import { readPageData } from './page-data.js';
import { initSwarm } from './features/swarm.js';
import { initGlassRefraction } from './features/glass-refraction.js';
import { initGlassLight } from './features/glass-light.js';
import { initNavHighlight } from './features/nav-highlight.js';
import { initNavLens } from './features/nav-lens.js';
import { initProjectTabs } from './features/project-tabs.js';
import { initStripFade } from './features/strip-fade.js';
import { initCardTools } from './features/card-tools.js';
import { initLightbox } from './features/lightbox.js';
import { initProjectDialog } from './features/project-dialog.js';
import { initContactForm } from './features/contact-form.js';
import { initCopyCv } from './features/copy-cv.js';
import { initSkills } from './features/skills.js';
import { initImageProtection } from './features/image-protection.js';
import { initPressSprings } from './features/press-springs.js';
import { initCentredCard } from './features/centred-card.js';
import { initDiscLight } from './features/disc-light.js';
import { initCardMotion } from './features/card-motion.js';

// Text the scripts need (project details, form messages), written into the page by build.py from content/*.json.
const pageData = readPageData();

initSwarm();
initGlassRefraction('.panel');
initGlassLight('.panel, .project-tab, button.skill-tag');
initNavHighlight();
initNavLens();
initProjectTabs();
initStripFade();
initCardTools();
initLightbox();
initProjectDialog(pageData.projects);
initContactForm(pageData.contactForm);
initCopyCv(pageData.cv);
initSkills(pageData.skills, pageData.projects);
initImageProtection();
initPressSprings();
initCentredCard();
initDiscLight();
initCardMotion();
