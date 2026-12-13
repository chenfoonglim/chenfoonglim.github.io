/* ============================================================
   swarm-portfolio.js: the Portfolio shape of the particle background.

   Sheets of water, one behind another, each rolling in slow waves.
   Swiping the project strip starts a current: the waves travel along with
   the cards, grow a little, and slow down gently afterwards. A swipe also
   sends extra waves out through a small water simulation. Near sheets are
   carried further than far ones. Switching tabs sends a wave across too.
   Everything is made to roll past rather than bob up and down: waves only
   travel one way, fade out at the ends instead of bouncing back, and the
   particles follow the water without springing (out.thick).
   Every project card has a swell behind it that follows the card. The
   swell of the card in use (pointed at, focused, or in the middle on
   phones) rises and lights up; during a fast swipe the swells sink, so
   they don't kick the water up as they rush past. Dev & security swells are stepped, art
   ones are smooth.
   ============================================================ */

/* The sheets, far to near.
   base     where the sheet's middle row sits: pixels from the top of the cards, as a share
            of the window height (the last one is measured up from the bottom of the window)
   depth    distance from the viewer, as a share of the camera distance
   spread   height of the sheet from its back row to its front row (share of the window height)
   roll     height of its own slow waves (share of the window height)
   drag     how much of a swipe the water picks up
   speed    how fast a slosh crosses it
   swell    how much the cards' swells lift it
   share    of the particles */
const SHEETS = [
    { base: -0.135, depth: 0.8,   spread: 0.022, roll: 0.013, drag: 0.45, speed: 0.34, swell: 0.5, share: 0.17 },
    { base: -0.07,  depth: 0.48,  spread: 0.034, roll: 0.02,  drag: 0.72, speed: 0.42, swell: 1,   share: 0.24 },
    { base: 0.005,  depth: 0.2,   spread: 0.06,  roll: 0.027, drag: 1,    speed: 0.5,  swell: 0.6, share: 0.25 },
    { base: 0.24,   depth: 0,     spread: 0.11,  roll: 0.034, drag: 1.2,  speed: 0.58, swell: 0,   share: 0.14 },
    { fromBottom: 0.05, depth: -0.22, spread: 0.11, roll: 0.036, drag: 1.5, speed: 0.66, swell: 0, share: 0.2 }
];
const SHEET_WIDTH = 1.4;             // in window widths, so the ends stay off screen

const CURRENT_EASE = 0.045;          // how quickly the current picks up and dies down, per frame
const MAX_CURRENT = 26;              // pixels per frame
const CARRY = 0.3;                   // how far the current carries the waves
const CURRENT_GROWTH = 0.9;          // how much taller the waves get in a full current

const CELLS = 90;                    // columns of water in each sheet's simulation
const END_CELLS = 12;                // at each end (off screen) waves fade out instead of bouncing back
const SWIPE_PUSH = 0.035;            // height of the waves a swipe sends out, per pixel the strip moves
const MAX_SWIPE = 40;                // pixels per frame; faster swipes count as this
const TAB_PUSH = 24;                 // the wave sent across when the tab changes
const MAX_SLOSH = 40;                // pixels
const LEVEL_FADE = 0.989;            // what is left of those waves after each step

const SWELL_HEIGHT = 0.035;          // share of the window height
const RAISED_HEIGHT = 0.14;
const SWELL_WIDTH = 0.62;            // half a swell's width, as a share of its card's width
const STEPS = 4;                     // levels in a stepped swell
const RISE_EASE = 0.06;              // how quickly a swell rises or sinks, per frame

export function createPortfolioShape(swarm) {
    const count = swarm.count;
    const sheetOf = new Uint8Array(count);
    const across = new Float32Array(count);      // -0.5..0.5, left to right
    const row = new Float32Array(count);         // -0.5 (back row) .. 0.5 (front row)

    const sheets = SHEETS.map(function (sheet, n) {
        return Object.assign({
            number: n,
            level: new Float32Array(CELLS),      // height of the water in each column, pixels
            flow: new Float32Array(CELLS),       // its speed to the right, between this column and the next
            middleY: 0,
            travelled: 0,                        // how far the current has carried its waves, pixels
            phase: 0                             // keeps new waves in step with the ones already travelling
        }, sheet);
    });

    const panels = document.querySelector('#portfolio .project-panels');
    const strips = Array.from(document.querySelectorAll('#portfolio .project-strip'));
    const swells = [];
    for (const strip of strips) {
        const panel = strip.closest('.project-panel');
        for (const item of strip.querySelectorAll(':scope > li')) {
            swells.push({
                item: item, card: item.querySelector('.project-card'), panel: panel,
                isSmooth: panel.dataset.trackPanel === 'design',
                height: 0, raised: 0, middle: 0, halfWidth: 1
            });
        }
    }
    let showing = [];                            // swells on screen this frame
    let shownStrip = null;
    let lastScroll = 0;
    let current = 0;                             // speed of the current, pixels per frame, to the right
    let rush = 0;                                // the same without its direction, 0..1

    let view = null;
    let time = 0;
    let calm = 1;                                // narrow screens get smaller, longer sloshes

    fillSheets();

    function fillSheets() {
        let first = 0;
        sheets.forEach(function (sheet, n) {
            const isLast = n === sheets.length - 1;
            const size = isLast ? count - first : Math.round(count * sheet.share);
            const rows = Math.max(6, Math.round(Math.sqrt(size / (swarm.isPhone ? 13 : 24))));
            const columns = Math.ceil(size / rows);
            sheet.first = first;
            sheet.last = first + size;
            sheet.rows = rows;
            sheet.columns = columns;
            first += size;
        });
        for (let i = 0; i < count; i++) {
            const place = swarm.slot[i];
            const n = sheets.findIndex(function (sheet) { return place < sheet.last; });
            const inSheet = place - sheets[n].first;
            const rowNumber = Math.floor(inSheet / sheets[n].columns);
            sheetOf[i] = n;
            row[i] = rowNumber / (sheets[n].rows - 1) - 0.5;
            // Every other row is shifted half a step, like bricks: no vertical stripes.
            across[i] = (inSheet % sheets[n].columns + (rowNumber % 2) * 0.5 + 0.25) / sheets[n].columns - 0.5;
        }
    }

    function layout(newView) {
        view = newView;
        calm = Math.min(1, 0.35 + view.width / 1800);
    }

    function update(newTime, steps, presence) {
        time = newTime;
        if (!panels) {
            return;
        }
        const strip = strips.find(function (one) { return !one.closest('.project-panel').hidden; });
        if (presence <= 0) {
            shownStrip = strip;
            lastScroll = strip ? strip.scrollLeft : 0;
            return;
        }

        const top = panels.getBoundingClientRect().top - view.height / 2;
        const cardsTop = Math.max(-view.height * 0.36, Math.min(view.height * 0.42, top));
        for (const sheet of sheets) {
            sheet.middleY = sheet.fromBottom !== undefined ?
                view.height * (0.5 - sheet.fromBottom) : cardsTop + sheet.base * view.height;
        }

        moveWater(strip, steps);
        moveSwells(steps);
    }

    // ── The water ──

    /* The strip's movement feeds a current, which carries each sheet's own waves
       along, and sends out extra waves.
       Those are a row of water columns: where the water is higher on one side
       than the other it flows downhill, and where more flows in than out it
       rises. Giving new water a height that matches its speed makes a wave that
       travels one way only; pushing it without that makes it bob in place. */
    function moveWater(strip, steps) {
        if (swarm.isStill || !strip) {
            return;
        }
        let moved = 0;
        let splash = 0;
        if (strip === shownStrip) {
            moved = -limit(strip.scrollLeft - lastScroll, MAX_SWIPE * steps);
        } else if (shownStrip) {
            splash = strips.indexOf(strip) > strips.indexOf(shownStrip) ? -TAB_PUSH : TAB_PUSH;
        }
        shownStrip = strip;
        lastScroll = strip.scrollLeft;

        const ease = 1 - Math.pow(1 - CURRENT_EASE, steps);
        current += (limit(moved / steps + splash * 4, MAX_CURRENT) - current) * ease;
        rush += (Math.min(1, Math.abs(current) / (MAX_CURRENT * 0.6)) - rush) * ease * 2;

        const push = (moved * SWIPE_PUSH + splash) * calm;
        const direction = push < 0 ? -1 : 1;
        const rounds = Math.max(1, Math.round(steps));
        for (const sheet of sheets) {
            sheet.travelled += current * steps * CARRY * sheet.drag;

            const level = sheet.level;
            const flow = sheet.flow;
            if (push !== 0) {
                const ripple = 0.17 * calm;
                sheet.phase += direction * sheet.speed * rounds * ripple;
                for (let c = 0; c < CELLS; c++) {
                    const shape = Math.sin(c * ripple - sheet.phase + sheet.number * 1.9);
                    const amount = Math.abs(push) * sheet.drag * shape;
                    level[c] = softLimit(level[c] + amount, MAX_SLOSH * calm);
                    flow[c] = softLimit(flow[c] + amount * direction, MAX_SLOSH * calm);
                }
            }
            for (let round = 0; round < rounds; round++) {
                for (let c = 0; c < CELLS - 1; c++) {
                    flow[c] = (flow[c] - sheet.speed * (level[c + 1] - level[c])) * LEVEL_FADE;
                }
                for (let c = 0; c < CELLS; c++) {
                    const flowIn = c > 0 ? flow[c - 1] : 0;
                    level[c] = (level[c] + sheet.speed * (flowIn - flow[c])) * LEVEL_FADE;
                    const fromEnd = Math.min(c, CELLS - 1 - c);
                    if (fromEnd < END_CELLS) {
                        const soak = 1 - 0.16 * Math.pow(1 - fromEnd / END_CELLS, 2);
                        level[c] *= soak;
                        flow[c] *= soak;
                    }
                }
            }
        }
    }

    /* A value between two columns, so the surface is smooth. */
    function between(values, place) {
        const at = Math.min(CELLS - 1.001, Math.max(0, place));
        const c = Math.floor(at);
        const share = at - c;
        const eased = share * share * (3 - 2 * share);
        return values[c] + (values[c + 1] - values[c]) * eased;
    }

    // ── The cards' swells ──

    function moveSwells(steps) {
        const ease = swarm.isStill ? 1 : 1 - Math.pow(1 - RISE_EASE, steps);
        showing = [];
        for (const swell of swells) {
            const isShown = !swell.panel.hidden;
            const inUse = isShown && (swell.item.matches(':hover') || swell.card.classList.contains('is-centred') ||
                swell.card.querySelector(':focus-visible') !== null);
            const wanted = isShown ? view.height * (inUse ? RAISED_HEIGHT : SWELL_HEIGHT) * (1 - 0.9 * rush) : 0;
            swell.height += (wanted - swell.height) * ease;
            swell.raised += ((inUse ? 1 - rush : 0) - swell.raised) * ease;
            if (swell.height > 0.5) {
                const box = swell.item.getBoundingClientRect();
                swell.middle = box.left + box.width / 2 - view.width / 2;
                swell.halfWidth = box.width * SWELL_WIDTH;
                if (Math.abs(swell.middle) < view.width * 0.8) {
                    showing.push(swell);
                }
            }
        }
    }

    function home(i, out) {
        const sheet = sheets[sheetOf[i]];
        const n = sheet.number;
        const r = row[i];
        const cell = (across[i] + 0.5) * (CELLS - 1) + r * 2.5;      // rows differ a little, so a slosh slants through the sheet

        // Its own slow waves: two sets crossing. Front rows are behind the back rows in time.
        const along = across[i] - sheet.travelled / (view.width * SHEET_WIDTH);
        const turnA = along * (13 - n * 1.3) + time * (0.00062 + n * 0.00005) + r * 2.1 + n * 1.7;
        const turnB = along * (23 - n * 2) - time * 0.00047 + r * 3.2 + n * 2.6;
        const roll = view.height * sheet.roll;
        let lift = roll * (1 + CURRENT_GROWTH * rush) * (Math.sin(turnA) + 0.55 * Math.sin(turnB));

        const slosh = between(sheet.level, cell);
        const flow = between(sheet.flow, cell);
        lift += slosh;

        // Water moves in circles: sideways as well as up and down.
        const x = across[i] * view.width * SHEET_WIDTH + roll * 0.9 * Math.cos(turnA) + flow * 0.6;

        let raisedLight = 0;
        if (sheet.swell > 0) {
            for (let s = 0; s < showing.length; s++) {
                const swell = showing[s];
                const aside = Math.abs(x - swell.middle) / swell.halfWidth;
                if (aside >= 1) {
                    continue;
                }
                let level = 0.5 + 0.5 * Math.cos(aside * Math.PI);
                if (!swell.isSmooth) {
                    level += (softSteps(level) - level) * (1 - rush);
                }
                level *= sheet.swell * (1 - 0.5 * (r + 0.5));
                lift += level * swell.height;
                raisedLight = Math.max(raisedLight, level * swell.raised);
            }
        }

        const z = view.cameraDistance * (sheet.depth - r * 0.1);
        const undoPerspective = 1 + z / view.cameraDistance;
        out.x = x * undoPerspective;
        out.y = (sheet.middleY + r * sheet.spread * view.height - lift) * undoPerspective;
        out.z = z;
        // Lit from the left: slopes facing that way are brighter, which gives the waves their shape.
        const slope = 0.5 - 0.5 * Math.cos(turnA);
        const crest = Math.max(0, Math.min(1, slosh / 30));
        const nearness = n / (sheets.length - 1);
        out.size = (1.75 + swarm.particleSize[i] * 0.25) * (1.1 - 0.1 * nearness) * (0.7 + 0.45 * slope);
        out.light = Math.min(0.85, 0.04 + 0.2 * nearness + 0.24 * slope + 0.3 * crest + 0.5 * raisedLight);
        out.firm = 0.8;
        out.thick = 1;
    }

    return { layout: layout, update: update, home: home };
}

/* Like limit(), but levels off smoothly instead of cutting the top flat. */
function softLimit(value, most) {
    return most * Math.tanh(value / most);
}

function limit(value, most) {
    return Math.max(-most, Math.min(most, value));
}

/* Turns a smooth 0..1 rise into steps with soft edges. */
function softSteps(amount) {
    const scaled = amount * STEPS;
    const whole = Math.floor(scaled);
    const part = Math.min(1, Math.max(0, (scaled - whole - 0.3) / 0.4));
    return (whole + part * part * (3 - 2 * part)) / STEPS;
}
