/* ============================================================
   swarm.js: thousands of fine particles on the canvas behind the
   whole page (<canvas id="page-background"> in the template).

   The particles take a new shape for each section of the page and
   slowly fly from one to the next as you scroll:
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
const MORPH_ZONE = 0.7;              // share of the window height over which one shape turns into the next
const MORPH_EASE = 0.025;            // how quickly the shown shape catches up with the scroll position, per frame
const MAX_MORPH_STEP = 0.005;        // most of one shape change per frame: a full change takes at least ~3.5 seconds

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

    const restLight = new Float32Array(count);    // 0..1: accent colour it has without moving

    // Each particle gets a random place number, so every shape picks its
    // particles from all over the shape before it.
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
    const shownBlend = { from: 0, to: 1, amount: 0 };
    let shownProgress = -1;             // which shape is shown (0..3, between = changing), eased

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
            morphDelay[i] = Math.random();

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
            placeParticlesAtHome();
            drawParticles();
        }
    }

    function placeParticlesAtHome() {
        const blend = currentBlend();
        updateShapes(blend, 1);
        const scatter = reduceMotion ? 2 : 20;
        for (let i = 0; i < count; i++) {
            findHome(i, blend);
            currentSize[i] = home.size;
            restLight[i] = home.light;
            x[i] = home.x + (Math.random() - 0.5) * scatter;
            y[i] = home.y + (Math.random() - 0.5) * scatter;
            z[i] = home.z + (Math.random() - 0.5) * scatter;
        }
    }

    // ── Which shape, and how far into the next one ──

    /* As each section's top edge passes through the middle of the window,
       the particles change from that section's shape to the next one's.
       Returns { from, to, amount } with amount 0..1. */
    function currentBlend(steps) {
        const middle = window.scrollY + height / 2;
        let progress = 0;
        for (let n = 1; n < sectionTops.length; n++) {
            const into = (middle - sectionTops[n]) / (height * MORPH_ZONE) + 0.5;
            progress += Math.min(1, Math.max(0, into));
        }

        // The shown shape follows the scroll position slowly, so a quick
        // scroll still gives an unhurried change.
        if (shownProgress < 0 || reduceMotion || !steps) {
            shownProgress = progress;
        } else {
            const catchUp = (progress - shownProgress) * MORPH_EASE * steps;
            const limit = MAX_MORPH_STEP * steps;
            shownProgress += Math.max(-limit, Math.min(limit, catchUp));
        }

        const from = Math.min(SHAPE_MAKERS.length - 2, Math.floor(shownProgress));
        shownBlend.from = from;
        shownBlend.to = from + 1;
        shownBlend.amount = shownProgress - from;
        return shownBlend;
    }

    /* How much of a shape is showing, 0..1. */
    function presenceOf(n, blend) {
        return n === blend.from ? 1 - blend.amount : (n === blend.to ? blend.amount : 0);
    }

    function updateShapes(blend, steps) {
        for (let n = 0; n < shapes.length; n++) {
            shapes[n].update(time, steps, presenceOf(n, blend));
        }
    }

    /* Puts particle i's home right now into `home`. While changing shape,
       particles set off at different moments (morphDelay), so the change
       flows instead of moving in lockstep. */
    function findHome(i, blend) {
        let amount = blend.amount;
        if (amount > 0 && amount < 1) {
            amount = Math.min(1, Math.max(0, (amount - morphDelay[i] * 0.5) / 0.5));
            amount = amount * amount * (3 - 2 * amount);      // ease in and out
        }
        home.jump = next.jump = false;
        home.thick = next.thick = 0;
        if (amount >= 1) {
            shapes[blend.to].home(i, home);
            return;
        }
        shapes[blend.from].home(i, home);
        if (amount > 0) {
            shapes[blend.to].home(i, next);
            home.x += (next.x - home.x) * amount;
            home.y += (next.y - home.y) * amount;
            home.z += (next.z - home.z) * amount;
            home.size += (next.size - home.size) * amount;
            home.light += (next.light - home.light) * amount;
            home.thick += (next.thick - home.thick) * amount;
            home.firm *= 1 - Math.min(1, amount * 4);             // let go early, so the change still flows
            home.jump = home.jump && amount < 0.3;
        }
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
        const blend = currentBlend(steps);
        updateShapes(blend, steps);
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
            findHome(i, blend);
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
            const speedLimit = MAX_SPEED + Math.sqrt(awayX * awayX + awayY * awayY + awayZ * awayZ) * TRAVEL_SPEED;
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
            let lit = Math.max(speed / SPEED_FOR_FULL_COLOR, restLight[i]);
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

        // Whatever a shape draws on top, once it has mostly formed.
        for (let n = 0; n < shapes.length; n++) {
            if (shapes[n].draw) {
                const formed = Math.min(1, Math.max(0, (presenceOf(n, shownBlend) - 0.8) / 0.2));
                shapes[n].draw(context, formed, drawColors);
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

    window.addEventListener('scroll', function () {
        scrollImpulse += window.scrollY - lastScrollY;
        scrollImpulse = Math.max(-MAX_SCROLL_IMPULSE, Math.min(MAX_SCROLL_IMPULSE, scrollImpulse));
        lastScrollY = window.scrollY;
        if (reduceMotion) {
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
