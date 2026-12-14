/* ============================================================
   swarm-about.js: the About shape of the particle background.

   The dot grid works like a sheet of pixels that is also a soft,
   rolling surface:
   - Slow hills travel through it. Dots on the side of a hill that
     faces the light are bigger and brighter, so the sheet looks 3D.
   - Dots grow and light up to draw two big icons beside the "About me"
     heading: </> for code on the left and a padlock for security on the
     right. They float up and down on the hills, and are bright in turn.
     Pointing at an area of work picks its icon. Narrow screens show one
     at a time, above the heading.
   The icons stay level with the heading: as the page scrolls, different
   dots light up, like a moving sign.
   ============================================================ */

// Pixels between dots. Closer together makes smaller, sharper icons; very large
// windows get a little more, so there are enough particles to fill them.
const GRID_SPACING_DESKTOP = 12;
const GRID_SPACING_TABLET = 11;
const GRID_SPACING_PHONE = 10;
// Dot sizes, as a share of that
const SMALLEST_DOT = 0.075;          // in a valley
const LARGEST_DOT = 0.26;            // on a hill
const PIXEL_SIZE = 0.46;             // a fully lit dot
const BESIDE_HEADING_FROM = 901;     // window width; narrower ones show one icon above it (same as in about.css)
const TURN_TIME = 4200;              // milliseconds each icon stays bright
const BRIGHT = 0.85;
const DIM = 0.5;

const HILL_LIFT = 20;                // pixels a hill moves its dots up the screen
const HILL_SPEED = 0.00016;
const HILL_LIGHT = 0.5;              // how much of the accent colour the lit side gets
const SCROLL_SHARE = 0.4;            // the hills move with the page at this share of its speed
const ICON_RIDES = 0.6;              // how much of a hill's height the icons float on; at 1 they bend out of shape

const CODE = 0;
const SECURITY = 1;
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
    ]
];
const ICON_ROWS = 13;

// The icon for each entry of the "Areas of work" list in content/profile.json:
// web development, mobile & desktop, cybersecurity, art & design (has none: -1).
const AREA_ICONS = [CODE, CODE, SECURITY, -1];

export function createAboutShape(swarm) {
    const count = swarm.count;
    const dotX = new Float32Array(count);        // on the screen, from its middle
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
    let places = null;                           // where the icons are on the page, see measure()
    let time = 0;
    let scrolled = 0;

    areas.forEach(function (area, n) {
        area.addEventListener('pointerenter', function () { chosen = AREA_ICONS[n]; });
        area.addEventListener('pointerleave', function () { chosen = -1; });
    });

    /* The grid fills the screen, a little back from the viewer. */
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
        for (let i = 0; i < count; i++) {
            const place = swarm.slot[i];
            if (place < columns * rows) {
                dotX[i] = spacing / 2 + (place % columns) * spacing - view.width / 2;
                dotY[i] = spacing / 2 + Math.floor(place / columns) * spacing - view.height / 2;
            } else {
                // Those that don't fit wait off screen.
                const angle = Math.random() * Math.PI * 2;
                const away = (0.65 + Math.random() * 0.4) * 1.2;
                dotX[i] = Math.cos(angle) * view.width * away;
                dotY[i] = Math.sin(angle) * view.height * away;
            }
        }
        measure();
    }

    /* Finds the icons' places on the page. */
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
        const left = menu.top < view.height / 2 ? Math.min(box.left, menu.left) : box.left;
        const needed = widthOf(CODE);
        // Beside the heading: as far out as the cards reach, or the window's edge if the icon needs more.
        const hasRoom = left - container.left >= needed + spacing;
        const isNarrow = view.width < BESIDE_HEADING_FROM || left - spacing < needed;
        places = {
            isNarrow: isNarrow,
            codeX: (left + (hasRoom ? container.left : 0)) / 2,
            // In the middle of the space above the cards, or right above the heading
            y: window.scrollY + (isNarrow ? box.top - spacing * (ICON_ROWS / 2 + 0.4) : (section.top + cards.top) / 2)
        };
    }

    function update(newTime, steps, presence) {
        time = newTime;
        scrolled = window.scrollY;
        target.fill(0);
        ease = swarm.isStill ? 1 : 1 - Math.pow(0.9, steps);
        if (!places || presence <= 0) {
            return;
        }
        const turn = swarm.isStill ? 0 : Math.floor(time / TURN_TIME);
        const bright = chosen >= 0 ? chosen : turn % ICONS.length;
        if (places.isNarrow) {
            drawIcon(bright, view.width / 2, BRIGHT);
            return;
        }
        // The same distance from the heading on both sides.
        drawIcon(CODE, places.codeX, bright === CODE ? BRIGHT : DIM);
        drawIcon(SECURITY, view.width - places.codeX, bright === SECURITY ? BRIGHT : DIM);
    }

    function widthOf(n) {
        return ICONS[n][0].length * spacing;
    }

    function drawIcon(n, middleX, amount) {
        const dots = ICONS[n];
        const firstColumn = Math.round(middleX / spacing - dots[0].length / 2);
        const firstRow = Math.round((places.y - scrolled) / spacing - ICON_ROWS / 2);
        for (let r = 0; r < ICON_ROWS; r++) {
            const row = firstRow + r;
            if (row < 0 || row >= rows) {
                continue;
            }
            for (let c = 0; c < dots[r].length; c++) {
                const column = firstColumn + c;
                if (dots[r][c] === '#' && column >= 0 && column < columns) {
                    target[row * columns + column] = amount;
                }
            }
        }
    }

    /* Height of the surface at a spot, about -1..1: three long waves that cross each other. */
    function heightAt(x, y) {
        const t = time * HILL_SPEED;
        return 0.45 * Math.sin(x * 0.0085 + y * 0.0048 - t * 5) +
            0.35 * Math.sin(x * -0.0052 + y * 0.0112 - t * 3.7 + 1.3) +
            0.2 * Math.sin(x * 0.0141 - y * 0.0093 - t * 6.1 + 4);
    }

    function home(i, out) {
        const place = swarm.slot[i];
        const wanted = place < target.length ? target[place] : 0;
        light[i] += (wanted - light[i]) * ease;

        const pageY = dotY[i] + scrolled * SCROLL_SHARE;
        const height = heightAt(dotX[i], pageY);
        // How much the surface here faces the light, which comes from the top left.
        const facing = (heightAt(dotX[i] + 24, pageY + 24) - height) * 2.4;
        const lit = Math.min(1, Math.max(0, 0.5 + facing * 0.6 + height * 0.35));
        const lift = HILL_LIFT * (1 - (1 - ICON_RIDES) * Math.min(1, light[i] * 2));
        const size = (SMALLEST_DOT + (LARGEST_DOT - SMALLEST_DOT) * lit * lit) * spacing;

        // Scaled up to cancel the perspective, so the dots land where they should on the screen.
        const undoPerspective = (view.cameraDistance + depth) / view.cameraDistance;
        out.x = dotX[i] * undoPerspective;
        out.y = (dotY[i] - height * lift) * undoPerspective;
        out.z = depth;
        out.size = size + Math.max(0, PIXEL_SIZE * spacing - size) * Math.min(1, light[i] * 1.15);
        out.light = Math.max(light[i], HILL_LIGHT * lit * lit);
        out.firm = Math.min(1, 0.4 + light[i] * 2);
    }

    return { layout: layout, measure: measure, update: update, home: home };
}
