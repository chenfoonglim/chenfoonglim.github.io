/* ============================================================
   swarm.js: thousands of fine particles on the canvas behind the
   whole page (<canvas id="page-background"> in the template).

   The particles take a new shape for each section of the page. They fly
   straight from wherever they are to the shape of the section you end up
   in: jumping from Home to Contact never shows the shapes in between.
     Home = lines of code that loosen into a brushstroke (swarm-home.js)
     About = a dot grid that draws pixel icons (swarm-about.js)
     Portfolio = sheets of water that slosh with the project strip (swarm-portfolio.js)
     Contact = a globe with messages flying to and from Perth (swarm-contact.js)

   How the particles move:
   - Every particle has a "home": its spot in the current shape.
     It is pulled toward that home by a spring. Some springs are stiff
     and some loose, so when the shape moves the loose particles trail
     behind and swing past: that's the "swish".
   - The pointer pushes particles away and drags them along. A click on
     empty space sends out a burst. Scrolling gives a little push too.
   - Fingers work the same way: a tap sends out a burst, dragging pulls
     particles along, and a quick swipe flings them a little further.
   - Other features can send a ripple: a ring that spreads out from a
     point and nudges the particles as it passes, like a drop in water
     (the skills card does this when clicked, js/features/skills.js).
     Send it with: window.dispatchEvent(new CustomEvent('swarm-ripple',
     { detail: { x, y } })), in window (screen) pixels.
   - Fast particles light up in the accent colour; resting ones are
     faint grey. Each particle has its own size (mostly fine dust, a few
     larger ones); nearer particles are bigger and brighter. In the dot
     grid every dot is the same size.

   3D: positions are in pixels from the middle of the screen, with z as
   depth (positive = further away). A particle at depth z is drawn at
   cameraDistance / (cameraDistance + z) of its size and distance from
   the middle, which gives perspective.

   Colours come from css/tokens.css.
   ============================================================ */

import { createHomeShape } from './swarm-home.js';
import { createAboutShape } from './swarm-about.js';
import { createPortfolioShape } from './swarm-portfolio.js';
import { createContactShape } from './swarm-contact.js';

const PARTICLE_COUNT_DESKTOP = 14000;
const PARTICLE_COUNT_PHONE = 5000;

/* One shape per section, in page order. Each one is an object with:
     layout(view)                   called when the window changes size
     update(time, steps, presence)  called once a frame; presence is how much of it shows, 0..1
     home(i, out)                   writes particle i's spot into out: x, y, z, size, and
                                    light (0..1, how much of the accent colour it has at rest);
                                    out.firm (0..1) holds it closer to its spot, for shapes that
                                    must read clearly; out.thick (0..1) stops it springing past
                                    its spot, like something moving in water;
                                    out.jump = true moves it there at once
     measure()                      optional: the page's layout changed
     draw(context, presence, colors) optional: draws on top of the particles */
const SHAPE_MAKERS = [createHomeShape, createAboutShape, createPortfolioShape, createContactShape];
const SECTION_IDS = ['home', 'aboutMe', 'portfolio', 'contact'];
const MORPH_TIME = 2000;             // milliseconds one shape takes to turn into another
const MORPH_STAGGER = 0.3;           // share of that time between the first particle setting off and the last
const MORPH_TRAVEL_SPEED = 0.1;      // like TRAVEL_SPEED, while changing shape
const EDGE_MARGIN = 0.06;            // how far past a section's edge the middle of the window must be, so
                                     // stopping right on an edge doesn't flip back and forth (share of its height)
const PASSING_SPEED = 28;            // pixels per frame: scrolling faster than this is only passing through
const PASSING_TIME = 700;            // milliseconds after which a section counts even at that speed
const JUMP_TIME = 2500;              // milliseconds a menu link's section is trusted before the page gets there

const SWARM_SIZE = 0.5;              // ring radius, as a share of the window width (the ring is
                                     // about 2.7 radii wide, so the screen shows about half)
const CAMERA_DISTANCE_PER_RADIUS = 2.4;   // the viewer stands this many ring radii from the middle
const SMALLEST_PARTICLE = 0.8;       // pixels, before perspective
const LARGEST_PARTICLE = 3;
const THICK_DAMPING = 0.66;          // the same for particles a shape calls "thick": they never overshoot
const DAMPING = 0.93;                // velocity kept each frame (lower = calmer)
const STIFFEST_SPRING = 0.012;       // pull toward home, per frame
const LOOSEST_SPRING = 0.0025;
const FIRM_SPRING = 0.03;            // for particles a shape holds firmly in place

// Reactions are kept gentle: particles should drift aside, not jump.
const POINTER_RADIUS = 150;          // pixels around the pointer that it affects
const POINTER_PUSH = 0.6;            // how hard particles are pushed away from the pointer
const POINTER_DRAG = 0.05;           // how much of the pointer's own movement particles pick up
const MAX_POINTER_SPEED = 12;        // a fast flick counts as no faster than this (pixels per frame)
const FLING_TIME = 350;              // milliseconds a lifted finger keeps sweeping particles (a swipe "throws" them)
const CLICK_RADIUS = 260;
const CLICK_PUSH = 4;
const SCROLL_PUSH = 0.12;
const RIPPLE_SPEED = 0.7;            // how fast a ripple's ring spreads (pixels per millisecond)
const RIPPLE_WIDTH = 60;             // thickness of the ring (pixels)
const RIPPLE_PUSH = 0.95;            // how hard the ring nudges particles outward
const RIPPLE_LIFE = 1800;            // milliseconds until a ripple has faded out
const MAX_RIPPLES = 4;
const MAX_SCROLL_IMPULSE = 80;       // a big scroll counts as no more than this (pixels)
const MAX_SPEED = 4.5;               // speed limit for reactions (pixels per frame)
const TRAVEL_SPEED = 0.012;          // particles far from home may go a little faster: this much per pixel away

// Text with no card behind it. Particles passing behind it shrink and dim, so it stays easy to read.
const QUIET_TEXT = '.hero-greeting, .hero-name, .hero-role, .hero-tagline, .section-title, .section-subtitle';
const QUIET_EDGE = 26;               // pixels around the text over which they fade back
const QUIET_SIZE = 0.5;

const SPEED_FOR_FULL_COLOR = 4;      // pixels per frame at which a particle is fully lit

// Particles are drawn in groups that share a colour, which is much faster
// than setting a colour per particle. 6 speed levels x 4 depth levels.
const SPEED_LEVELS = 6;
const DEPTH_LEVELS = 4;

export function initSwarm() {
    const canvas = document.getElementById('page-background');
    if (!canvas || !canvas.getContext) {
        return;
    }
    const context = canvas.getContext('2d');
    const reduceMotion = prefersReducedMotion();
    const colors = readBackgroundColors();
    const fillStyles = makeFillStyles(colors);
    const drawColors = {
        bright: function (opacity) { return rgba(colors.accentLight, opacity); },
        text: function (opacity) { return rgba(colors.text, opacity); }
    };

    let width = 0;
    let height = 0;
    let swarmRadius = 0;
    let cameraDistance = 1000;
    const count = isPhoneSized() ? PARTICLE_COUNT_PHONE : PARTICLE_COUNT_DESKTOP;

    // One entry per particle, in flat arrays (fast for thousands of particles).
    const x = new Float32Array(count);
    const y = new Float32Array(count);
    const z = new Float32Array(count);
    const velocityX = new Float32Array(count);
    const velocityY = new Float32Array(count);
    const velocityZ = new Float32Array(count);
    const screenX = new Float32Array(count);
    const screenY = new Float32Array(count);
    const screenSize = new Float32Array(count);
    const currentSize = new Float32Array(count);
    const spring = new Float32Array(count);
    const particleSize = new Float32Array(count);
    const morphDelay = new Float32Array(count);   // 0..1: when this particle sets off for the next shape
    const role = new Int32Array(count);           // which spot of the shape it takes: home(role[i], …)

    // Where each particle was when the shape started to change, and how it was moving.
    const from = {
        x: new Float32Array(count), y: new Float32Array(count), z: new Float32Array(count),
        velocityX: new Float32Array(count), velocityY: new Float32Array(count),
        size: new Float32Array(count), light: new Float32Array(count)
    };

    const restLight = new Float32Array(count);    // 0..1: accent colour it has without moving

    // Each particle gets a random place number, so a shape's parts are mixed evenly.
    const slot = new Int32Array(count);

    // The shapes write their answers here instead of making a new object
    // for every particle every frame.
    const home = { x: 0, y: 0, z: 0, size: 1, light: 0, firm: 0, thick: 0, jump: false };
    const next = { x: 0, y: 0, z: 0, size: 1, light: 0, firm: 0, thick: 0, jump: false };
    let shapes = [];

    // Lists of particle numbers per colour group, refilled every frame.
    const groupCount = SPEED_LEVELS * DEPTH_LEVELS;
    const groupMembers = [];
    const groupSizes = new Int32Array(groupCount);
    for (let group = 0; group < groupCount; group++) {
        groupMembers.push(new Int32Array(count));
    }

    const pointer = {
        x: -9999, y: -9999,
        movementX: 0, movementY: 0,     // eased pointer speed, pixels per frame
        isActive: false
    };
    const bursts = [];                  // clicks waiting to be applied: [{ x, y }]
    const ripples = [];                 // spreading rings: [{ x, y, startTime }]
    let scrollImpulse = 0;
    let lastScrollY = window.scrollY;
    let sectionTops = [];
    let quietTexts = [];                // boxes of text to keep clear: [{ left, right, top, bottom }], on the page
    let quietNow = [];                  // the ones on screen this frame, in screen pixels
    let shown = 0;                      // the section whose shape the particles have or are taking
    let formed = 1;                     // how far they are, 0..1
    const drawnOnTop = SECTION_IDS.map(function () { return 0; });   // 0..1 per shape, see draw()
    let jump = null;                    // { section, until }: where a clicked link is taking the page
    let passing = { section: 0, since: 0 };
    let scrollSpeed = 0;                // pixels per frame, eased
    let lastFrameScrollY = window.scrollY;

    let lastFrameTime = performance.now();
    let time = Math.random() * 100000;  // start the wandering at a random point

    createParticles();
    shapes = SHAPE_MAKERS.map(function (makeShape) {
        return makeShape({
            count: count, slot: slot, particleSize: particleSize,
            isPhone: isPhoneSized(), isStill: reduceMotion, ripple: startRipple
        });
    });
    resizeCanvas();
    jumpTo(window.location.hash.slice(1));       // opened with a link to a section
    shown = jump ? jump.section : sectionInView();
    placeParticlesAtHome();

    if (reduceMotion) {
        drawParticles();
    } else {
        requestAnimationFrame(animate);
    }

    // ── Setup ──

    function createParticles() {
        // A shuffled list of place numbers: particle i gets slot[i].
        for (let i = 0; i < count; i++) {
            slot[i] = i;
        }
        for (let i = count - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            const swap = slot[i];
            slot[i] = slot[j];
            slot[j] = swap;
        }

        for (let i = 0; i < count; i++) {
            spring[i] = LOOSEST_SPRING + Math.random() * (STIFFEST_SPRING - LOOSEST_SPRING);
            role[i] = i;

            // Cubing a random number makes small values common and large ones rare:
            // mostly fine dust, with the odd bigger particle.
            particleSize[i] = SMALLEST_PARTICLE + (LARGEST_PARTICLE - SMALLEST_PARTICLE) * Math.pow(Math.random(), 3);
            currentSize[i] = particleSize[i];
        }
    }

    function measureSections() {
        sectionTops = SECTION_IDS.map(function (id) {
            const section = document.getElementById(id);
            return section ? section.getBoundingClientRect().top + window.scrollY : 0;
        });
        quietTexts = Array.from(document.querySelectorAll(QUIET_TEXT)).map(function (element) {
            const text = document.createRange();
            text.selectNodeContents(element);
            const box = text.getBoundingClientRect();
            return { left: box.left, right: box.right, top: box.top + window.scrollY, bottom: box.bottom + window.scrollY };
        });
        for (const shape of shapes) {
            if (shape.measure) {
                shape.measure();
            }
        }
    }

    function resizeCanvas() {
        const size = fitCanvasToWindow(canvas, context);
        width = size.width;
        height = size.height;
        swarmRadius = width * SWARM_SIZE;
        cameraDistance = swarmRadius * CAMERA_DISTANCE_PER_RADIUS;
        const view = { width: width, height: height, radius: swarmRadius, cameraDistance: cameraDistance, isPhone: isPhoneSized() };
        for (const shape of shapes) {
            shape.layout(view);
        }
        measureSections();
        if (reduceMotion) {
            shown = sectionInView();
            placeParticlesAtHome();
            drawParticles();
        }
    }

    function placeParticlesAtHome() {
        formed = 1;
        drawnOnTop.fill(0);
        drawnOnTop[shown] = 1;
        updateShapes(1);
        const scatter = reduceMotion ? 2 : 20;
        for (let i = 0; i < count; i++) {
            findHome(i);
            currentSize[i] = home.size;
            restLight[i] = home.light;
            x[i] = home.x + (Math.random() - 0.5) * scatter;
            y[i] = home.y + (Math.random() - 0.5) * scatter;
            z[i] = home.z + (Math.random() - 0.5) * scatter;
        }
    }

    // ── Which shape ──

    /* The section at the middle of the window. The shown one keeps its place
       until the middle is a little way past its edge. */
    function sectionInView() {
        const middle = window.scrollY + height / 2;
        let section = 0;
        for (let n = 1; n < sectionTops.length; n++) {
            const margin = height * EDGE_MARGIN * (n > shown ? 1 : -1);
            if (middle >= sectionTops[n] + margin) {
                section = n;
            }
        }
        return section;
    }

    /* A link to a section was used: its shape can start forming right away,
       before the page has scrolled there. */
    function jumpTo(id) {
        const section = SECTION_IDS.indexOf(id);
        if (section >= 0) {
            jump = { section: section, until: performance.now() + JUMP_TIME };
        }
    }

    /* The section whose shape should show now. Sections the page is only
       rushing past are left out. */
    function wantedSection(steps) {
        const scrolled = window.scrollY;
        scrollSpeed += (Math.abs(scrolled - lastFrameScrollY) / steps - scrollSpeed) * Math.min(1, 0.25 * steps);
        lastFrameScrollY = scrolled;

        const inView = sectionInView();
        if (jump) {
            if (inView !== jump.section && performance.now() < jump.until) {
                return jump.section;
            }
            jump = null;
        }
        if (inView !== passing.section) {
            passing = { section: inView, since: time };
        }
        const isPassing = scrollSpeed > PASSING_SPEED && time - passing.since < PASSING_TIME;
        return isPassing ? shown : inView;
    }

    /* Starts the change to another section's shape, from wherever the
       particles are now (which may be halfway through an earlier change). */
    function changeShape(section) {
        const goesDown = section > shown;
        shown = section;
        formed = 0;
        from.x.set(x);
        from.y.set(y);
        from.z.set(z);
        from.velocityX.set(velocityX);
        from.velocityY.set(velocityY);
        from.size.set(currentSize);
        from.light.set(restLight);
        updateShapes(1);
        shareOutSpots(goesDown);
    }

    /* Gives every particle a spot in the new shape that lies in about the same
       part of it as the particle does in the old one: the leftmost particles
       get the leftmost spots, and among those the highest get the highest. The
       whole swarm then moves together, without paths crossing all over. */
    function shareOutSpots(goesDown) {
        const placeX = new Float32Array(count);
        const placeY = new Float32Array(count);
        for (let i = 0; i < count; i++) {
            const perspective = cameraDistance / (cameraDistance + Math.max(z[i], -cameraDistance * 0.6));
            placeX[i] = x[i] * perspective;
            placeY[i] = y[i] * perspective;
        }
        const particles = inReadingOrder(placeX, placeY);
        for (let i = 0; i < count; i++) {
            shapes[shown].home(i, next);
            const perspective = cameraDistance / (cameraDistance + Math.max(next.z, -cameraDistance * 0.6));
            placeX[i] = next.x * perspective;
            placeY[i] = next.y * perspective;
        }
        const spots = inReadingOrder(placeX, placeY);
        for (let n = 0; n < count; n++) {
            const i = particles[n];
            role[i] = spots[n];
            // One side sets off first, so the change sweeps across the screen.
            const along = goesDown ? n / count : 1 - n / count;
            morphDelay[i] = along * 0.8 + Math.random() * 0.2;
        }
    }

    /* Particle numbers sorted into columns from left to right, and from top to bottom within each. */
    function inReadingOrder(placeX, placeY) {
        const order = sortedBy(placeX, Int32Array.from({ length: count }, function (_, i) { return i; }));
        const columnSize = Math.ceil(Math.sqrt(count));
        for (let first = 0; first < count; first += columnSize) {
            const column = order.subarray(first, Math.min(count, first + columnSize));
            column.set(sortedBy(placeY, column));
        }
        return order;
    }

    /* Sorts particle numbers by a value each. The value and the number are packed
       into one big number, because plain numbers sort much faster than objects. */
    function sortedBy(values, members) {
        const keys = new Float64Array(members.length);
        for (let n = 0; n < members.length; n++) {
            const value = Math.max(-30000, Math.min(30000, values[members[n]]));
            keys[n] = Math.round((value + 30000) * 16) * 65536 + members[n];
        }
        keys.sort();
        return Int32Array.from(keys, function (key) { return key % 65536; });
    }

    function updateShapes(steps) {
        for (let n = 0; n < shapes.length; n++) {
            shapes[n].update(time, steps, n === shown ? Math.max(0.01, formed) : 0);
            // What a shape draws on top appears once it has mostly formed, and fades when it goes.
            const wanted = n === shown ? Math.min(1, Math.max(0, (formed - 0.8) / 0.2)) : 0;
            const change = wanted - drawnOnTop[n];
            drawnOnTop[n] += Math.max(-0.06 * steps, Math.min(0.06 * steps, change));
        }
    }

    /* Puts particle i's home right now into `home`. While the shape changes, that
       is a point travelling from where the particle was to its spot in the new
       shape; some set off a little later than others (morphDelay). */
    function findHome(i) {
        home.jump = next.jump = false;
        home.thick = next.thick = 0;
        if (formed >= 1) {
            shapes[shown].home(role[i], home);
            return;
        }
        shapes[shown].home(role[i], next);
        let amount = Math.min(1, Math.max(0, (formed - morphDelay[i] * MORPH_STAGGER) / (1 - MORPH_STAGGER)));
        amount = amount * amount * (3 - 2 * amount);              // ease in and out
        home.x = from.x[i] + (next.x - from.x[i]) * amount;
        home.y = from.y[i] + (next.y - from.y[i]) * amount;
        home.z = from.z[i] + (next.z - from.z[i]) * amount;
        home.size = from.size[i] + (next.size - from.size[i]) * amount;
        home.light = from.light[i] + (next.light - from.light[i]) * amount;
        // Held close to that point on the way, so the swarm arrives without swinging past.
        home.firm = 0.8 + (next.firm - 0.8) * amount;
        home.thick = 0.9 + (next.thick - 0.9) * amount;
        home.jump = next.jump && amount > 0.6;
    }

    // ── Each frame ──

    function animate(now) {
        // Steps are measured in "60fps frames", so the speed is the same on
        // 120Hz screens; a long pause (hidden tab) counts as at most 3 frames.
        const steps = Math.min((now - lastFrameTime) / 16.67, 3);
        lastFrameTime = now;
        time += steps * 16.67;

        moveParticles(steps);
        drawParticles();
        requestAnimationFrame(animate);
    }

    function moveParticles(steps) {
        const wanted = wantedSection(steps);
        if (wanted !== shown) {
            changeShape(wanted);
        }
        const isChanging = formed < 1;
        formed = Math.min(1, formed + steps * 16.67 / MORPH_TIME);
        updateShapes(steps);
        if (isChanging) {
            // Particles that haven't set off yet glide to a stop instead of freezing.
            const glide = Math.pow(0.95, steps);
            for (let i = 0; i < count; i++) {
                from.x[i] += from.velocityX[i] * steps;
                from.y[i] += from.velocityY[i] * steps;
                from.velocityX[i] *= glide;
                from.velocityY[i] *= glide;
            }
            scrollImpulse = 0;                   // the jump itself shouldn't stir them up
        }
        const travelSpeed = isChanging ? MORPH_TRAVEL_SPEED : TRAVEL_SPEED;
        const looseDamping = Math.pow(DAMPING, steps);
        const thickDamping = Math.pow(THICK_DAMPING, steps);

        // Ease the pointer's speed so a flick sweeps particles, a still pointer doesn't.
        pointer.movementX *= 0.85;
        pointer.movementY *= 0.85;
        scrollImpulse *= 0.9;

        const burst = bursts.shift();

        // Ripples: each ring's radius and strength this frame; old ones are dropped.
        for (let r = ripples.length - 1; r >= 0; r--) {
            const age = time - ripples[r].startTime;
            if (age > RIPPLE_LIFE) {
                ripples.splice(r, 1);
            } else {
                const fade = 1 - age / RIPPLE_LIFE;
                ripples[r].radius = age * RIPPLE_SPEED;
                ripples[r].strength = fade * fade * RIPPLE_PUSH;
            }
        }

        for (let i = 0; i < count; i++) {
            findHome(i);
            currentSize[i] = home.size;
            restLight[i] = home.light;
            if (home.jump) {
                x[i] = home.x;
                y[i] = home.y;
                z[i] = home.z;
                velocityX[i] = velocityY[i] = velocityZ[i] = 0;
                continue;
            }

            // Spring toward home.
            const awayX = home.x - x[i];
            const awayY = home.y - y[i];
            const awayZ = home.z - z[i];
            const pull = spring[i] + (FIRM_SPRING - spring[i]) * home.firm;
            const drift = 0.05 * (1 - 0.8 * home.firm);
            let pushX = awayX * pull;
            let pushY = awayY * pull;
            let pushZ = awayZ * pull;

            // A gentle uneven drift so nothing looks rigid.
            pushX += drift * Math.sin(y[i] * 0.004 + time * 0.0007);
            pushY += drift * Math.sin(z[i] * 0.004 + time * 0.0006);
            pushZ += drift * Math.sin(x[i] * 0.004 + time * 0.0005);

            // Scrolling nudges particles the other way, loose ones more.
            pushY -= scrollImpulse * spring[i] * SCROLL_PUSH;

            // The pointer: push away, and drag along with its movement.
            if (pointer.isActive) {
                const dx = screenX[i] - pointer.x;
                const dy = screenY[i] - pointer.y;
                const distanceSquared = dx * dx + dy * dy;
                if (distanceSquared < POINTER_RADIUS * POINTER_RADIUS) {
                    const distance = Math.sqrt(distanceSquared) || 1;
                    const closeness = 1 - distance / POINTER_RADIUS;
                    const strength = closeness * closeness;
                    pushX += (dx / distance) * strength * POINTER_PUSH + pointer.movementX * strength * POINTER_DRAG;
                    pushY += (dy / distance) * strength * POINTER_PUSH + pointer.movementY * strength * POINTER_DRAG;
                    pushZ += strength * POINTER_PUSH * 0.6;
                }
            }

            // A click: one strong outward kick.
            if (burst) {
                const dx = screenX[i] - burst.x;
                const dy = screenY[i] - burst.y;
                const distance = Math.sqrt(dx * dx + dy * dy) || 1;
                if (distance < CLICK_RADIUS) {
                    const strength = 1 - distance / CLICK_RADIUS;
                    pushX += (dx / distance) * strength * CLICK_PUSH;
                    pushY += (dy / distance) * strength * CLICK_PUSH;
                    pushZ += (Math.random() - 0.5) * strength * CLICK_PUSH;
                }
            }

            // Ripples: particles inside a ring get a soft outward nudge.
            for (let r = 0; r < ripples.length; r++) {
                const ripple = ripples[r];
                const dx = screenX[i] - ripple.x;
                const dy = screenY[i] - ripple.y;
                const distance = Math.sqrt(dx * dx + dy * dy) || 1;
                const fromRing = Math.abs(distance - ripple.radius);
                if (fromRing < RIPPLE_WIDTH) {
                    const strength = Math.cos((fromRing / RIPPLE_WIDTH) * Math.PI / 2) * ripple.strength;
                    pushX += (dx / distance) * strength;
                    pushY += (dy / distance) * strength;
                    pushZ -= strength * 0.5;            // and a little toward the viewer, so the ring shows
                }
            }

            const damping = looseDamping + (thickDamping - looseDamping) * home.thick;
            velocityX[i] = velocityX[i] * damping + pushX * steps;
            velocityY[i] = velocityY[i] * damping + pushY * steps;
            velocityZ[i] = velocityZ[i] * damping + pushZ * steps;

            // Speed limit, so no reaction can fling a particle across the screen.
            // Particles far from home (changing shape) may travel faster.
            const speedLimit = MAX_SPEED + Math.sqrt(awayX * awayX + awayY * awayY + awayZ * awayZ) * travelSpeed;
            const speedSquared = velocityX[i] * velocityX[i] + velocityY[i] * velocityY[i] + velocityZ[i] * velocityZ[i];
            if (speedSquared > speedLimit * speedLimit) {
                const slowDown = speedLimit / Math.sqrt(speedSquared);
                velocityX[i] *= slowDown;
                velocityY[i] *= slowDown;
                velocityZ[i] *= slowDown;
            }

            x[i] += velocityX[i] * steps;
            y[i] += velocityY[i] * steps;
            z[i] += velocityZ[i] * steps;
        }
    }

    /* 1 = right behind some text, 0 = clear of it. */
    function quietness(screenPlaceX, screenPlaceY) {
        let most = 0;
        for (let n = 0; n < quietNow.length; n++) {
            const box = quietNow[n];
            const outX = Math.max(box.left - screenPlaceX, screenPlaceX - box.right, 0);
            const outY = Math.max(box.top - screenPlaceY, screenPlaceY - box.bottom, 0);
            if (outX < QUIET_EDGE && outY < QUIET_EDGE) {
                most = Math.max(most, 1 - Math.sqrt(outX * outX + outY * outY) / QUIET_EDGE);
            }
        }
        return most;
    }

    function drawParticles() {
        const scrolled = window.scrollY;
        quietNow = quietTexts.filter(function (box) {
            return box.bottom > scrolled && box.top < scrolled + height;
        }).map(function (box) {
            return { left: box.left, right: box.right, top: box.top - scrolled, bottom: box.bottom - scrolled };
        });

        context.clearRect(0, 0, width, height);
        groupSizes.fill(0);

        // Travelling particles would all light up at once; they stay fainter while the shape changes.
        const fullColorSpeed = SPEED_FOR_FULL_COLOR * (1 + 4 * Math.sin(formed * Math.PI));
        const middleX = width / 2;
        const middleY = height / 2;

        // Project every particle onto the screen and sort it into a colour group.
        for (let i = 0; i < count; i++) {
            const depth = Math.max(z[i], -cameraDistance * 0.6);   // never behind the viewer
            const perspective = cameraDistance / (cameraDistance + depth);
            screenX[i] = middleX + x[i] * perspective;
            screenY[i] = middleY + y[i] * perspective;
            screenSize[i] = currentSize[i] * perspective;

            // Off screen: skip drawing.
            if (screenX[i] < -4 || screenX[i] > width + 4 || screenY[i] < -4 || screenY[i] > height + 4) {
                continue;
            }

            const speed = Math.sqrt(velocityX[i] * velocityX[i] + velocityY[i] * velocityY[i] + velocityZ[i] * velocityZ[i]);
            let lit = Math.max(speed / fullColorSpeed, restLight[i]);
            const quiet = quietness(screenX[i], screenY[i]);
            if (quiet > 0) {
                lit *= 1 - quiet;
                screenSize[i] *= 1 - (1 - QUIET_SIZE) * quiet;
            }
            const speedLevel = Math.min(SPEED_LEVELS - 1, Math.floor(lit * SPEED_LEVELS));
            // perspective runs from about 0.7 (far) to 1.6 (near)
            const nearness = Math.min(1, Math.max(0, (perspective - 0.7) / 0.8));
            const depthLevel = Math.min(DEPTH_LEVELS - 1, Math.floor(nearness * DEPTH_LEVELS));

            const group = speedLevel * DEPTH_LEVELS + depthLevel;
            groupMembers[group][groupSizes[group]] = i;
            groupSizes[group] += 1;
        }

        // Draw each group in one go: one small square per particle.
        for (let group = 0; group < groupCount; group++) {
            const size = groupSizes[group];
            if (size === 0) {
                continue;
            }
            const members = groupMembers[group];

            context.fillStyle = fillStyles[group];
            context.beginPath();
            for (let n = 0; n < size; n++) {
                const i = members[n];
                const dotSize = screenSize[i];
                context.rect(screenX[i] - dotSize / 2, screenY[i] - dotSize / 2, dotSize, dotSize);
            }
            context.fill();
        }

        // Whatever a shape draws on top.
        for (let n = 0; n < shapes.length; n++) {
            if (shapes[n].draw) {
                shapes[n].draw(context, drawnOnTop[n], drawColors);
            }
        }
    }

    // ── Events ──

    function movePointer(clientX, clientY) {
        if (pointer.isActive) {
            pointer.movementX += (clientX - pointer.x) * 0.3;
            pointer.movementY += (clientY - pointer.y) * 0.3;
            pointer.movementX = Math.max(-MAX_POINTER_SPEED, Math.min(MAX_POINTER_SPEED, pointer.movementX));
            pointer.movementY = Math.max(-MAX_POINTER_SPEED, Math.min(MAX_POINTER_SPEED, pointer.movementY));
        }
        pointer.x = clientX;
        pointer.y = clientY;
        pointer.isActive = true;
    }

    // Mouse and pen.
    window.addEventListener('pointermove', function (event) {
        if (event.pointerType !== 'touch') {
            movePointer(event.clientX, event.clientY);
        }
    }, { passive: true });

    // Fingers. Touch events keep coming while the page scrolls under the
    // finger (pointer events stop), so dragging and swiping always work.
    let flingTimer = 0;
    let touchIsOnNav = false;            // dragging the nav lens shouldn't stir the particles
    window.addEventListener('touchstart', function (event) {
        const touch = event.touches[0];
        touchIsOnNav = Boolean(event.target.closest && event.target.closest('.site-nav'));
        if (touchIsOnNav) {
            return;
        }
        clearTimeout(flingTimer);
        pointer.isActive = false;           // a new touch starts fresh, with no speed
        pointer.movementX = 0;
        pointer.movementY = 0;
        movePointer(touch.clientX, touch.clientY);
    }, { passive: true });

    window.addEventListener('touchmove', function (event) {
        if (touchIsOnNav) {
            return;
        }
        const touch = event.touches[0];
        movePointer(touch.clientX, touch.clientY);
    }, { passive: true });

    function liftFinger(event) {
        if (event.touches.length > 0) {
            return;
        }
        // Keep sweeping for a moment, so a quick swipe throws the particles.
        clearTimeout(flingTimer);
        flingTimer = setTimeout(function () {
            pointer.isActive = false;
        }, FLING_TIME);
    }
    window.addEventListener('touchend', liftFinger, { passive: true });
    window.addEventListener('touchcancel', liftFinger, { passive: true });

    document.documentElement.addEventListener('pointerleave', function () {
        pointer.isActive = false;
    });

    window.addEventListener('swarm-ripple', function (event) {
        if (reduceMotion || !event.detail) {
            return;
        }
        startRipple(event.detail.x, event.detail.y);
    });

    function startRipple(x, y) {
        if (ripples.length >= MAX_RIPPLES) {
            ripples.shift();
        }
        ripples.push({ x: x, y: y, startTime: time, radius: 0, strength: 0 });
    }

    window.addEventListener('pointerdown', function (event) {
        if (clickedSomethingInteractive(event)) {
            return;
        }
        bursts.push({ x: event.clientX, y: event.clientY });
    }, { passive: true });

    // Links to a section (menu, buttons), and the menu's lens when it is dragged to one.
    document.addEventListener('click', function (event) {
        const link = event.target.closest && event.target.closest('a[href^="#"]');
        if (link) {
            jumpTo(link.getAttribute('href').slice(1));
        }
    });
    window.addEventListener('swarm-jump', function (event) {
        jumpTo(event.detail);
    });
    // Scrolling by hand during a jump calls it off.
    function cancelJump() {
        jump = null;
    }
    window.addEventListener('wheel', cancelJump, { passive: true });
    window.addEventListener('touchmove', cancelJump, { passive: true });

    window.addEventListener('scroll', function () {
        scrollImpulse += window.scrollY - lastScrollY;
        scrollImpulse = Math.max(-MAX_SCROLL_IMPULSE, Math.min(MAX_SCROLL_IMPULSE, scrollImpulse));
        lastScrollY = window.scrollY;
        if (reduceMotion) {
            shown = sectionInView();
            placeParticlesAtHome();
            drawParticles();
        }
    }, { passive: true });

    onWindowResize(resizeCanvas);

    // Sections change height as images load; measure again when the page settles.
    window.addEventListener('load', measureSections);
    if (window.ResizeObserver) {
        new ResizeObserver(measureSections).observe(document.body);
    }
}


/* One fill colour per group: slow far particles are faint grey,
   fast near ones are bright accent. */
function makeFillStyles(colors) {
    const accent = mixColors(colors.accentLight, colors.accent, 0.5);
    const styles = [];
    for (let speedLevel = 0; speedLevel < SPEED_LEVELS; speedLevel++) {
        for (let depthLevel = 0; depthLevel < DEPTH_LEVELS; depthLevel++) {
            const lit = speedLevel / (SPEED_LEVELS - 1);
            const nearness = (depthLevel + 0.5) / DEPTH_LEVELS;
            const color = mixColors(colors.rest, accent, lit);
            const restingOpacity = colors.restOpacity * (1.5 + 2.6 * nearness);
            const opacity = Math.min(0.95, restingOpacity + lit * 0.55);
            styles.push(rgba(color, opacity));
        }
    }
    return styles;
}

// ── Helpers ──

/* Colours the swarm draws with, read from css/tokens.css.
   Each colour is [red, green, blue]. */
function readBackgroundColors() {
    return {
        accentLight: readCssColor('--color-accent-light', [169, 196, 238]),
        accent: readCssColor('--color-accent', [143, 179, 232]),
        text: readCssColor('--color-text', [238, 241, 245]),
        rest: readCssColor('--particle-color', [142, 152, 164]),
        restOpacity: parseFloat(readCssValue('--particle-opacity')) || 0.16
    };
}

/* Makes the canvas fill the window, sharp on high-resolution screens.
   Returns the size in CSS pixels. */
function fitCanvasToWindow(canvas, context) {
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    return { width: width, height: height };
}

/* Calls back when the window really changes size. Mobile browsers change
   the height a little while scrolling (the address bar hides); that is ignored. */
function onWindowResize(callback) {
    let lastWidth = window.innerWidth;
    let lastHeight = window.innerHeight;
    window.addEventListener('resize', function () {
        const widthChanged = window.innerWidth !== lastWidth;
        const heightChangedALot = Math.abs(window.innerHeight - lastHeight) > 120;
        if (!widthChanged && !heightChangedALot) {
            return;
        }
        lastWidth = window.innerWidth;
        lastHeight = window.innerHeight;
        callback();
    });
}

/* True if a click landed on something that does its own thing
   (a link, button, card, pop-up or the nav bar), so the swarm should ignore it. */
function clickedSomethingInteractive(event) {
    const target = event.target;
    return Boolean(target.closest && target.closest('a, button, input, textarea, label, .panel, dialog, .site-nav'));
}

function prefersReducedMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function isPhoneSized() {
    return window.innerWidth < 700;
}

/* Mixes two [r, g, b] colours. amount 0 = first colour, 1 = second colour. */
function mixColors(first, second, amount) {
    return [
        Math.round(first[0] + (second[0] - first[0]) * amount),
        Math.round(first[1] + (second[1] - first[1]) * amount),
        Math.round(first[2] + (second[2] - first[2]) * amount)
    ];
}

function rgba(color, opacity) {
    return 'rgba(' + color[0] + ',' + color[1] + ',' + color[2] + ',' + opacity.toFixed(3) + ')';
}

function readCssValue(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/* Reads a CSS colour variable as [red, green, blue]. */
function readCssColor(name, fallback) {
    const value = readCssValue(name);
    if (!value) {
        return fallback;
    }
    // Let the browser parse any colour format, then read back its #rrggbb form.
    const probe = document.createElement('canvas').getContext('2d');
    probe.fillStyle = value;
    const hex = probe.fillStyle;
    if (hex.charAt(0) !== '#') {
        return fallback;
    }
    return [
        parseInt(hex.slice(1, 3), 16),
        parseInt(hex.slice(3, 5), 16),
        parseInt(hex.slice(5, 7), 16)
    ];
}
