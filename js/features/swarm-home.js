/* ============================================================
   swarm-home.js: the Home shape of the particle background.

   "Developer & Designer" as one ribbon. It comes in from the right at
   the back as straight lines of code (dashes of different lengths, some
   in the accent colour, like text in a code editor), sweeps round the
   left of the page, and loosens into a brushstroke on its way out at
   the front. The particles flow along it, so code keeps turning into paint.
   The change is spread over most of the ribbon: each particle leaves its
   line at its own moment and drifts over slowly, so there is no spot where
   code suddenly becomes paint.
   About a tenth of the particles float around it as loose dust.
   ============================================================ */

const SHARE_IN_RIBBON = 0.95;
const ARC_START = 62 * Math.PI / 180;      // where the ribbon comes in (0 = right, 90 = top, 180 = left)
const ARC_END = 305 * Math.PI / 180;       // where it would leave; both ends are off screen
const JOURNEY_TIME = 120000;               // milliseconds for a particle to travel the whole ribbon
const CODE_UNTIL = 0.14;                   // share of the way round where the first particles leave their line
const LOOSEN_SPREAD = 0.2;                 // the last ones leave this much further on
const LOOSEN_TIME = 0.36;                  // how much of the way each one takes to become paint
const STROKE_ENDS = 0.8;                   // the bristles run dry from here on, each at its own moment

const CODE_LINES_DESKTOP = 11;
const CODE_LINES_PHONE = 9;
const CODE_WIDTH = 0.12;                   // half the ribbon's width, as a share of the window height
const BRUSH_WIDTH = 0.12;
const BRISTLES = 13;

export function createHomeShape(swarm) {
    const count = swarm.count;
    const inRibbon = new Uint8Array(count);
    const along = new Float32Array(count);         // 0..1: place along the ribbon at time 0
    const lastAlong = new Float32Array(count);
    const line = new Float32Array(count);          // -1..1: which line of code
    const bristle = new Float32Array(count);       // about -1..1: which bristle of the brush
    const smear = new Float32Array(count);         // how far the brush drags it along
    const loosenAt = new Float32Array(count);      // where it starts to leave its line of code
    const runsDry = new Float32Array(count);       // where its bristle leaves no more paint
    const loose = new Float32Array(count);         // off the surface of the ribbon
    const codeLight = new Float32Array(count);
    const dust = new Float32Array(count * 3);

    let view = null;
    let time = 0;
    let path = null;

    writeCode();

    /* Fills each line with "words": runs of particles with gaps between them. */
    function writeCode() {
        const lines = swarm.isPhone ? CODE_LINES_PHONE : CODE_LINES_DESKTOP;
        const words = [];
        let totalLength = 0;
        for (let n = 0; n < lines; n++) {
            let place = Math.random() * 0.02;
            while (place < 1) {
                // One statement: an indent, a few words, then space to the end of the line.
                place += 0.012 * Math.floor(Math.random() * 3);
                const wordCount = 2 + Math.floor(Math.random() * 5);
                for (let w = 0; w < wordCount && place < 1; w++) {
                    const length = 0.006 + Math.random() * 0.02;
                    const kind = Math.random();
                    words.push({
                        line: n, start: place, length: length, from: totalLength,
                        light: kind < 0.2 ? 0.6 : (kind < 0.45 ? 0.35 : 0.12)
                    });
                    totalLength += length;
                    place += length + 0.005;
                }
                place += 0.012 + Math.random() * 0.03;
            }
        }

        let w = 0;
        const inCode = Math.round(count * SHARE_IN_RIBBON);
        for (let i = 0; i < count; i++) {
            const place = swarm.slot[i];
            if (place < inCode) {
                inRibbon[i] = 1;
                const at = (place + 0.5) / inCode * totalLength;
                w = findWord(words, at);
                along[i] = (words[w].start + at - words[w].from) % 1;
                line[i] = lines > 1 ? words[w].line / (lines - 1) * 2 - 1 : 0;
                codeLight[i] = words[w].light;
            }
            // Bristles: more of them near the middle of the brush, each with a little thickness,
            // and the odd splash beyond the edge.
            const spread = (Math.random() + Math.random()) - 1;
            bristle[i] = Math.round(spread * BRISTLES) / BRISTLES + (Math.random() - 0.5) * 0.012;
            if (Math.random() < 0.03) {
                bristle[i] = (Math.random() * 2 - 1) * 1.6;
            }
            smear[i] = (Math.random() - 0.5) * 0.06;
            loosenAt[i] = CODE_UNTIL + Math.random() * LOOSEN_SPREAD;
            // Neighbouring hairs run dry at different places.
            const hair = Math.sin(Math.round(spread * BRISTLES) * 12.9898) * 43758.5453;
            runsDry[i] = STROKE_ENDS + (hair - Math.floor(hair)) * 0.09 + (Math.random() - 0.5) * 0.02;
            loose[i] = Math.random() - 0.5;
            lastAlong[i] = -1;

            const angle = Math.random() * Math.PI * 2;
            const up = Math.random() * 2 - 1;
            const distance = 0.3 + 1.05 * Math.random();
            const around = Math.sqrt(1 - up * up) * distance;
            dust[i * 3] = angle;
            dust[i * 3 + 1] = up * distance;
            dust[i * 3 + 2] = around;
        }
    }

    function layout(newView) {
        view = newView;
    }

    /* The path: a wide oval leaning a little, whose middle is toward the right
       edge of the screen, so code crosses the top, turns at the left edge and
       paint crosses the bottom. It sways slowly. */
    function update(newTime) {
        time = newTime;
        const lean = -0.06 + 0.03 * Math.sin(time * 0.00013);
        path = {
            x: view.width * (0.42 + 0.015 * Math.sin(time * 0.00011)),
            y: view.height * (-0.01 + 0.015 * Math.sin(time * 0.00017 + 0.5)),
            wide: view.width * (0.86 + 0.02 * Math.sin(time * 0.00019)),
            high: view.height * (0.37 + 0.015 * Math.sin(time * 0.00023 + 1)),
            leanSine: Math.sin(lean),
            leanCosine: Math.cos(lean)
        };
    }

    function home(i, out) {
        out.jump = false;
        if (!inRibbon[i]) {
            const angle = dust[i * 3] + time * 0.00005;
            const far = dust[i * 3 + 2];
            out.x = Math.cos(angle) * far * view.width * 0.7;
            out.y = dust[i * 3 + 1] * view.height * 0.6;
            out.z = Math.sin(angle) * far * view.radius;
            out.size = swarm.particleSize[i];
            out.light = 0;
            out.firm = 0;
            return;
        }

        const share = (along[i] + time / JOURNEY_TIME) % 1;
        // Past the end it starts again at the beginning (both are off screen).
        out.jump = share < lastAlong[i] - 0.5;
        lastAlong[i] = share;

        // Slower toward the end, so paint is laid on thicker than code.
        const place = 0.05 + 0.9 * (1 - Math.pow(1 - share, 1.65));
        const paint = smoothStep((place - loosenAt[i]) / LOOSEN_TIME);
        const at = place + smear[i] * paint;
        const angle = ARC_START + (ARC_END - ARC_START) * at;
        const cosine = Math.cos(angle);
        const sine = Math.sin(angle);

        // The brush presses down (wider) and eases off (narrower) as it goes.
        const press = 0.68 + 0.45 * Math.sin((at - 0.52) * 9);
        const halfWidth = view.height * (CODE_WIDTH + (BRUSH_WIDTH * press - CODE_WIDTH) * paint);
        const across = (line[i] + (bristle[i] - line[i]) * paint) * halfWidth;

        // Step sideways: the lines are ovals inside each other, so they never cross in the tight bend.
        const x = cosine * (path.wide + across);
        const y = -sine * (path.high + across) + loose[i] * view.height * 0.003 * paint;

        // The top of the oval is far away and the bottom is close. The ribbon also
        // rolls a little, so one edge is nearer than the other.
        const z = view.radius * (0.35 * sine + 0.05) + across * 0.8 * Math.sin(at * 7 + time * 0.0001);
        const undoPerspective = 1 + z / view.cameraDistance;
        out.x = (path.x + x * path.leanCosine - y * path.leanSine) * undoPerspective;
        out.y = (path.y + x * path.leanSine + y * path.leanCosine) * undoPerspective;
        out.z = z;

        const codeSize = 1.9;
        const dry = at > runsDry[i] ? Math.max(0, 1 - (at - runsDry[i]) * 40) : 1;
        out.size = (codeSize + (1.3 + swarm.particleSize[i] * 0.4 - codeSize) * paint) * dry;
        out.light = codeLight[i] * (1 - paint) + 0.34 * paint;
        out.firm = 0.6;
    }

    return { layout: layout, update: update, home: home };
}

/* The word that covers this length along all the words put end to end. */
function findWord(words, at) {
    let low = 0;
    let high = words.length - 1;
    while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        if (words[middle].from <= at) {
            low = middle;
        } else {
            high = middle - 1;
        }
    }
    return low;
}

function smoothStep(amount) {
    const a = Math.min(1, Math.max(0, amount));
    return a * a * (3 - 2 * a);
}
