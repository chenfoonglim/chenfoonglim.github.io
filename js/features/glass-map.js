/* glass-map.js: the map drawing moved to displacement-map.js. This file
   stays so a browser still holding an older cached glass-refraction.js
   or lens-view.js (which import from here) keeps working. */

export { drawDisplacementMap } from './displacement-map.js';
