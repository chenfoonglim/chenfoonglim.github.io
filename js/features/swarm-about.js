/* ============================================================
   swarm-about.js: the About shape of the particle background.

   The dot grid works like a sheet of pixels. Around the "About me"
   heading, dots grow and light up to draw three big icons: </> for code,
   a padlock for security and a paint brush for art. One is bright at a
   time, in turn; pointing at an area of work picks its icon. Code is on
   the left and the other two on the right; where only one fits there they
   take turns, and phones show one at a time, above the heading.
   The icons stay level with the heading: as the page scrolls, different
   dots light up, like a moving sign.
   ============================================================ */

const GRID_SPACING_DESKTOP = 17;     // pixels between dots
const GRID_SPACING_TABLET = 15;
const GRID_SPACING_PHONE = 13;
const DOT_SIZE = 1.6;
const PIXEL_SIZE = 7.5;              // a fully lit dot
const TURN_TIME = 3400;              // milliseconds each icon stays bright
const BRIGHT = 0.85;
const DIM = 0.5;

const CODE = 0;
const SECURITY = 1;
const ART = 2;
const ICONS = [
    [   // Code: </>
        '...........##.......',
        '...........##.......',
        '....##....##..##....',
        '...##.....##...##...',
        '..##......##....##..',
        '.##......##......##.',
        '##.......##.......##',
        '.##......##......##.',
        '..##....##......##..',
        '...##...##.....##...',
        '....##..##....##....',
        '.......##...........',
        '.......##...........'
    ],
    [   // Security: a padlock
        '...######...',
        '..########..',
        '..##....##..',
        '..##....##..',
        '..##....##..',
        '..##....##..',
        '############',
        '############',
        '#####..#####',
        '#####..#####',
        '#####..#####',
        '############',
        '############'
    ],
    [   // Art: a paint brush
        '...........##',
        '..........###',
        '.........###.',
        '........###..',
        '.......###...',
        '......###....',
        '.....###.....',
        '..##.#.......',
        '.####........',
        '.#####.......',
        '#####........',
        '####.........',
        '##...........'
    ]
];
const ICON_ROWS = 13;
const GAP = 2;                       // empty columns between two icons

// The icon for each entry of the "Areas of work" list in content/profile.json:
// web development, mobile & desktop, cybersecurity, art & design.
const AREA_ICONS = [CODE, CODE, SECURITY, ART];

export function createAboutShape(swarm) {
    const count = swarm.count;
    const dotX = new Float32Array(count);
    const dotY = new Float32Array(count);
    const light = new Float32Array(count);       // eased, so pixels fade in and out
    let target = new Float32Array(1);            // the light wanted for each dot of the grid

    const title = document.querySelector('#aboutMe .section-title');
    const areas = Array.from(document.querySelectorAll('#aboutMe .work-area'));
    const nav = document.querySelector('.site-nav');
    let chosen = -1;                             // the icon of the area under the pointer

    let view = null;
    let spacing = GRID_SPACING_DESKTOP;
    let columns = 1;
    let rows = 1;
    let depth = 0;
    let ease = 1;
    let heading = null;                          // the heading's place on the page, see measure()

    areas.forEach(function (area, n) {
        area.addEventListener('pointerenter', function () { chosen = AREA_ICONS[n]; });
        area.addEventListener('pointerleave', function () { chosen = -1; });
    });

    /* The grid fills the screen. It sits a little back from the viewer, and
       its spots are scaled up to cancel the perspective, so the dots land
       exactly on the screen grid. Particles that don't fit wait off screen. */
    function layout(newView) {
        view = newView;
        spacing = view.isPhone ? GRID_SPACING_PHONE : (view.width < 1400 ? GRID_SPACING_TABLET : GRID_SPACING_DESKTOP);
        while (Math.ceil(view.width / spacing) * Math.ceil(view.height / spacing) > count) {
            spacing += 0.5;
        }
        columns = Math.ceil(view.width / spacing);
        rows = Math.ceil(view.height / spacing);
        depth = view.cameraDistance * 0.08;
        target = new Float32Array(columns * rows);
        const undoPerspective = (view.cameraDistance + depth) / view.cameraDistance;
        for (let i = 0; i < count; i++) {
            const place = swarm.slot[i];
            if (place < columns * rows) {
                dotX[i] = (spacing / 2 + (place % columns) * spacing - view.width / 2) * undoPerspective;
                dotY[i] = (spacing / 2 + Math.floor(place / columns) * spacing - view.height / 2) * undoPerspective;
            } else {
                const angle = Math.random() * Math.PI * 2;
                const away = (0.65 + Math.random() * 0.4) * 1.2 * undoPerspective;
                dotX[i] = Math.cos(angle) * view.width * away;
                dotY[i] = Math.sin(angle) * view.height * away;
            }
        }
        measure();
    }

    function measure() {
        if (!title) {
            return;
        }
        const text = document.createRange();
        text.selectNodeContents(title);
        const box = text.getBoundingClientRect();
        const container = title.getBoundingClientRect();
        const section = title.closest('section').getBoundingClientRect();
        const cards = title.nextElementSibling.getBoundingClientRect();
        const menu = nav.getBoundingClientRect();
        // The menu covers the top middle on wider screens, so the icons keep clear of it too.
        const menuIsOnTop = menu.top < view.height / 2;
        heading = {
            top: box.top + window.scrollY,
            left: menuIsOnTop ? Math.min(box.left, menu.left) : box.left,
            right: menuIsOnTop ? Math.max(box.right, menu.right) : box.right,
            middle: (section.top + cards.top) / 2 + window.scrollY,     // of the space above the cards
            containerLeft: container.left,
            containerRight: container.right
        };
    }

    function update(time, steps, presence) {
        target.fill(0);
        ease = 1 - Math.pow(0.9, steps);
        if (swarm.isStill) {
            ease = 1;
        }
        if (!heading || presence <= 0) {
            return;
        }
        const turn = swarm.isStill ? 0 : Math.floor(time / TURN_TIME);
        const active = chosen >= 0 ? chosen : turn % ICONS.length;
        const middleY = heading.middle - window.scrollY;
        const leftSpace = heading.left - spacing;
        const rightSpace = view.width - heading.right - spacing;
        const amount = function (n) { return n === active ? BRIGHT : DIM; };

        if (leftSpace < widthOf(CODE)) {
            // Narrow screens: one at a time, above the heading.
            drawIcon(active, view.width / 2, heading.top - window.scrollY - spacing * (ICON_ROWS / 2 + 0.4), BRIGHT);
            return;
        }
        drawIcon(CODE, sideMiddle(heading.containerLeft, heading.left, 0, widthOf(CODE)), middleY, amount(CODE));

        const bothWidth = widthOf(SECURITY) + GAP * spacing + widthOf(ART);
        if (rightSpace >= bothWidth) {
            const middleX = sideMiddle(heading.right, heading.containerRight, view.width, bothWidth);
            drawIcon(SECURITY, middleX - (bothWidth - widthOf(SECURITY)) / 2, middleY, amount(SECURITY));
            drawIcon(ART, middleX + (bothWidth - widthOf(ART)) / 2, middleY, amount(ART));
        } else {
            // Room for one: whichever is bright, or the next to be.
            const shown = active === ART ? ART : SECURITY;
            drawIcon(shown, sideMiddle(heading.right, heading.containerRight, view.width, widthOf(shown)), middleY, amount(shown));
        }
    }

    function widthOf(n) {
        return ICONS[n][0].length * spacing;
    }

    /* The middle of the space beside the heading: as far as the cards reach, or
       up to the window's edge if the icons need more. */
    function sideMiddle(from, to, windowEdge, needed) {
        if (to - from >= needed + spacing) {
            return (from + to) / 2;
        }
        return windowEdge === 0 ? to / 2 : (from + windowEdge) / 2;
    }

    function drawIcon(n, middleX, middleY, amount) {
        const icon = ICONS[n];
        const firstColumn = Math.round(middleX / spacing - icon[0].length / 2);
        const firstRow = Math.round(middleY / spacing - ICON_ROWS / 2);
        for (let r = 0; r < ICON_ROWS; r++) {
            const row = firstRow + r;
            if (row < 0 || row >= rows) {
                continue;
            }
            for (let c = 0; c < icon[r].length; c++) {
                const column = firstColumn + c;
                if (icon[r][c] === '#' && column >= 0 && column < columns) {
                    target[row * columns + column] = amount;
                }
            }
        }
    }

    function home(i, out) {
        const place = swarm.slot[i];
        const wanted = place < target.length ? target[place] : 0;
        light[i] += (wanted - light[i]) * ease;
        out.x = dotX[i];
        out.y = dotY[i];
        out.z = depth;
        out.size = DOT_SIZE + (PIXEL_SIZE - DOT_SIZE) * Math.min(1, light[i] * 1.15);
        out.light = light[i];
        out.firm = Math.min(1, 0.3 + light[i] * 2);
    }

    return { layout: layout, measure: measure, update: update, home: home };
}
