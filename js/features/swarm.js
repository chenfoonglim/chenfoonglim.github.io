/* ============================================================
   swarm.js: thousands of fine particles on the canvas behind the
   whole page (<canvas id="page-background"> in the template).

   The particles take a new shape for each section of the page and
   slowly fly from one to the next as you scroll:
     Home = a big twisted ring off to the right (about half on screen)
     About = a dot grid
     Portfolio = a field of dots rolling in slow waves
     Contact = a slowly turning globe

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

const PARTICLE_COUNT_DESKTOP = 14000;
const PARTICLE_COUNT_PHONE = 5000;

// The shapes. "sections" uses them in this order, one per section.
const RING = 0;
const GRID = 1;
const WAVE = 2;
const GLOBE = 3;
const SECTION_SHAPES = [RING, GRID, WAVE, GLOBE];
const SECTION_IDS = ['home', 'aboutMe', 'portfolio', 'contact'];
const MORPH_ZONE = 0.7;              // share of the window height over which one shape turns into the next
const MORPH_EASE = 0.025;            // how quickly the shown shape catches up with the scroll position, per frame
const MAX_MORPH_STEP = 0.005;        // most of one shape change per frame: a full change takes at least ~3.5 seconds

const SWARM_SIZE = 0.5;              // ring radius, as a share of the window width (the ring is
                                     // about 2.7 radii wide, so the screen shows about half)
const CAMERA_DISTANCE_PER_RADIUS = 2.4;   // the viewer stands this many ring radii from the middle
const SMALLEST_PARTICLE = 0.8;       // pixels, before perspective
const LARGEST_PARTICLE = 3;
const SHARE_IN_RING = 0.9;           // the rest of the particles float in the halo
const GRID_SPACING_DESKTOP = 17;     // pixels between grid dots (same as the old dot background)
const GRID_SPACING_PHONE = 15;
const GRID_DEPTH = 0.08;             // how far back the grid sits (a share of the camera distance): a little fainter than the swarm
const GRID_DOT_SIZE = 1.6;           // pixels

const DAMPING = 0.93;                // velocity kept each frame (lower = calmer)
const STIFFEST_SPRING = 0.012;       // pull toward home, per frame
const LOOSEST_SPRING = 0.0025;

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

    let width = 0;
    let height = 0;
    let swarmRadius = 0;
    let cameraDistance = 1000;
    let gridDepth = 0;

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

    // Ring: each particle's spot in the ring (about -1..1), its turn angle and turn speed.
    const ringX = new Float32Array(count);
    const ringY = new Float32Array(count);
    const ringZ = new Float32Array(count);
    const turnOffset = new Float32Array(count);
    const turnSpeed = new Float32Array(count);

    // Grid, wave and globe spots. Each particle gets a random place number (slot)
    // so the grid, wave and globe pick particles from all over the ring.
    const slot = new Int32Array(count);
    const gridX = new Float32Array(count);
    const gridY = new Float32Array(count);
    const waveAcross = new Float32Array(count);   // 0..1, left to right
    const waveDeep = new Float32Array(count);     // 0..1, near to far
    const globeHeight = new Float32Array(count);  // -1..1
    const globeAngle = new Float32Array(count);

    // findHome() writes its answer here instead of making a new object
    // for every particle every frame.
    const home = { x: 0, y: 0, z: 0 };
    let ringCentre = null;
    let ringShape = null;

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
    let shownProgress = -1;             // which shape is shown (0..3, between = changing), eased

    let lastFrameTime = performance.now();
    let time = Math.random() * 100000;  // start the wandering at a random point

    createParticles();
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

        // The wave is a field of rows; wider than it is deep.
        const waveColumns = Math.ceil(Math.sqrt(count * 2.2));
        const waveRows = Math.ceil(count / waveColumns);

        for (let i = 0; i < count; i++) {
            if (Math.random() < SHARE_IN_RING) {
                placeInRing(i);
            } else {
                placeInHalo(i);
            }

            turnOffset[i] = Math.random() * Math.PI * 2;
            // Particles nearer the middle turn faster than outer ones, so the shape swirls.
            const distanceFromAxis = Math.sqrt(ringX[i] * ringX[i] + ringZ[i] * ringZ[i]);
            turnSpeed[i] = (0.00008 + Math.random() * 0.00003) / (0.5 + distanceFromAxis);
            spring[i] = LOOSEST_SPRING + Math.random() * (STIFFEST_SPRING - LOOSEST_SPRING);
            morphDelay[i] = Math.random();

            // Cubing a random number makes small values common and large ones rare:
            // mostly fine dust, with the odd bigger particle.
            particleSize[i] = SMALLEST_PARTICLE + (LARGEST_PARTICLE - SMALLEST_PARTICLE) * Math.pow(Math.random(), 3);
            currentSize[i] = particleSize[i];

            const place = slot[i];
            waveAcross[i] = (place % waveColumns) / (waveColumns - 1);
            waveDeep[i] = Math.floor(place / waveColumns) / (waveRows - 1);

            // Spread evenly over a sphere (a "Fibonacci sphere").
            globeHeight[i] = 1 - 2 * (place + 0.5) / count;
            globeAngle[i] = place * 2.39996;     // the golden angle, in radians
        }
    }

    /* A spot in the ring: go round the loop (aroundLoop), then out from its
       centre line by a random amount inside the tube. The tube is thicker in
       three places, and the loop dips up and down twice, like a twisted ribbon. */
    function placeInRing(i) {
        const aroundLoop = Math.random() * Math.PI * 2;
        const tubeThickness = 0.14 + 0.26 * (0.5 + 0.5 * Math.sin(aroundLoop * 3 + 1));
        const aroundTube = Math.random() * Math.PI * 2;
        const outFromCentre = tubeThickness * Math.sqrt(Math.random());

        const distanceFromMiddle = 1 + outFromCentre * Math.cos(aroundTube);
        ringX[i] = distanceFromMiddle * Math.cos(aroundLoop);
        ringZ[i] = distanceFromMiddle * Math.sin(aroundLoop);
        ringY[i] = outFromCentre * Math.sin(aroundTube) + 0.28 * Math.sin(aroundLoop * 2);
    }

    /* A spot in the halo: a random direction, anywhere from close in to a bit past the ring. */
    function placeInHalo(i) {
        const angle = Math.random() * Math.PI * 2;
        const up = Math.random() * 2 - 1;
        const ring = Math.sqrt(1 - up * up);
        const distance = 0.3 + 1.05 * Math.random();
        ringX[i] = Math.cos(angle) * ring * distance;
        ringY[i] = up * distance;
        ringZ[i] = Math.sin(angle) * ring * distance;
    }

    /* The grid fills the screen. It sits a little back from the viewer (so it
       is drawn a bit fainter than the nearest swarm particles), and its spots are scaled up to
       cancel the perspective, so the dots land exactly on the screen grid.
       Particles that don't fit wait just outside the screen. */
    function layoutGrid() {
        let spacing = isPhoneSized() ? GRID_SPACING_PHONE : GRID_SPACING_DESKTOP;
        while (Math.ceil(width / spacing) * Math.ceil(height / spacing) > count) {
            spacing += 0.5;              // very large screens: spread the dots out
        }
        const columns = Math.ceil(width / spacing);
        const rows = Math.ceil(height / spacing);
        const dotsThatFit = columns * rows;
        const undoPerspective = (cameraDistance + gridDepth) / cameraDistance;

        for (let i = 0; i < count; i++) {
            const place = slot[i];
            if (place < dotsThatFit) {
                gridX[i] = (spacing / 2 + (place % columns) * spacing - width / 2) * undoPerspective;
                gridY[i] = (spacing / 2 + Math.floor(place / columns) * spacing - height / 2) * undoPerspective;
            } else {
                const angle = Math.random() * Math.PI * 2;
                const away = 0.65 + Math.random() * 0.4;
                gridX[i] = Math.cos(angle) * width * away * undoPerspective * 1.2;
                gridY[i] = Math.sin(angle) * height * away * undoPerspective * 1.2;
            }
        }
    }

    function measureSections() {
        sectionTops = SECTION_IDS.map(function (id) {
            const section = document.getElementById(id);
            return section ? section.getBoundingClientRect().top + window.scrollY : 0;
        });
    }

    function resizeCanvas() {
        const size = fitCanvasToWindow(canvas, context);
        width = size.width;
        height = size.height;
        swarmRadius = width * SWARM_SIZE;
        cameraDistance = swarmRadius * CAMERA_DISTANCE_PER_RADIUS;
        gridDepth = cameraDistance * GRID_DEPTH;
        layoutGrid();
        measureSections();
        if (reduceMotion) {
            placeParticlesAtHome();
            drawParticles();
        }
    }

    function placeParticlesAtHome() {
        const blend = currentBlend();
        ringCentre = swarmCentre(time);
        ringShape = swarmShape(time);
        for (let i = 0; i < count; i++) {
            currentSize[i] = findHome(i, blend);
            x[i] = home.x + (Math.random() - 0.5) * 20;
            y[i] = home.y + (Math.random() - 0.5) * 20;
            z[i] = home.z + (Math.random() - 0.5) * 20;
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

        const from = Math.min(SECTION_SHAPES.length - 2, Math.floor(shownProgress));
        return {
            from: SECTION_SHAPES[from],
            to: SECTION_SHAPES[from + 1],
            amount: shownProgress - from
        };
    }

    /* Puts particle i's home right now into `home`, and returns its size.
       While changing shape, particles set off at different moments
       (morphDelay), so the change flows instead of moving in lockstep. */
    function findHome(i, blend) {
        let amount = blend.amount;
        if (amount > 0 && amount < 1) {
            amount = Math.min(1, Math.max(0, (amount - morphDelay[i] * 0.5) / 0.5));
            amount = amount * amount * (3 - 2 * amount);      // ease in and out
        }
        if (amount >= 1) {
            shapeHome(blend.to, i);
        } else {
            shapeHome(blend.from, i);
            if (amount > 0) {
                const fromX = home.x;
                const fromY = home.y;
                const fromZ = home.z;
                shapeHome(blend.to, i);
                home.x = fromX + (home.x - fromX) * amount;
                home.y = fromY + (home.y - fromY) * amount;
                home.z = fromZ + (home.z - fromZ) * amount;
            }
        }
        // In the grid every dot is the same size.
        const inGrid = (blend.from === GRID ? 1 - amount : 0) + (blend.to === GRID ? amount : 0);
        return particleSize[i] + (GRID_DOT_SIZE - particleSize[i]) * inGrid;
    }

    function shapeHome(shape, i) {
        if (shape === RING) {
            ringHome(i);
        } else if (shape === GRID) {
            home.x = gridX[i];
            home.y = gridY[i];
            home.z = gridDepth;
        } else if (shape === WAVE) {
            waveHome(i);
        } else {
            globeHome(i);
        }
    }

    // ── The ring ──

    /* The middle of the ring sits near the right edge of the screen, so the
       left half sweeps across the page as a wide arc. It wanders a little
       around that spot on slow, overlapping waves. */
    function swarmCentre(t) {
        return {
            x: width * (0.4 + 0.06 * Math.sin(t * 0.00011) + 0.03 * Math.sin(t * 0.00027 + 1.3)),
            y: height * (0.06 + 0.06 * Math.sin(t * 0.00017 + 0.5) + 0.03 * Math.sin(t * 0.00031 + 2.1)),
            z: swarmRadius * 0.2 * Math.sin(t * 0.00013 + 2)
        };
    }

    /* How stretched the ring is right now, and how much it is tilted. */
    function swarmShape(t) {
        const tilt = 1.05 + 0.25 * Math.sin(t * 0.00007);   // radians: about 60°, seen from above at an angle
        return {
            stretchX: 1.35 + 0.25 * Math.sin(t * 0.00019),
            stretchY: 0.85 + 0.2 * Math.sin(t * 0.00023 + 1),
            breathe: 1 + 0.07 * Math.sin(t * 0.0004),
            tiltSine: Math.sin(tilt),
            tiltCosine: Math.cos(tilt)
        };
    }

    /* A particle's spot in the ring, turned around the vertical axis,
       tilted, stretched, and moved to the ring's centre. */
    function ringHome(i) {
        const turn = turnOffset[i] + time * turnSpeed[i];
        const turnSine = Math.sin(turn);
        const turnCosine = Math.cos(turn);
        const distance = swarmRadius * ringShape.breathe;

        // Turn around the vertical (y) axis.
        const turnedX = ringX[i] * turnCosine - ringZ[i] * turnSine;
        const turnedZ = ringX[i] * turnSine + ringZ[i] * turnCosine;
        const turnedY = ringY[i];

        // Tilt toward the viewer (around the x axis).
        const tiltedY = turnedY * ringShape.tiltCosine - turnedZ * ringShape.tiltSine;
        const tiltedZ = turnedY * ringShape.tiltSine + turnedZ * ringShape.tiltCosine;

        home.x = ringCentre.x + turnedX * distance * ringShape.stretchX;
        home.y = ringCentre.y + tiltedY * distance * ringShape.stretchY;
        home.z = ringCentre.z + tiltedZ * distance;
    }

    // ── The wave and the globe ──

    /* A field of dots lying below eye level and stretching away, with slow
       swells rolling across it. Perspective makes the far rows bunch up
       toward a horizon just below the middle of the screen. */
    function waveHome(i) {
        const across = waveAcross[i];
        const deep = waveDeep[i];
        const swell = Math.sin(across * 10 + time * 0.0011) + 0.6 * Math.sin(deep * 8 - time * 0.0008 + across * 4);
        home.x = (across - 0.5) * width * 1.8;
        home.z = cameraDistance * (-0.3 + 2.6 * deep);
        home.y = height * (0.3 + 0.07 * swell);
    }

    /* A slowly turning ball of dots off to the right. */
    function globeHome(i) {
        const up = globeHeight[i];
        const around = Math.sqrt(1 - up * up);
        const angle = globeAngle[i] + time * 0.00015;
        const ballX = Math.cos(angle) * around;
        const ballZ = Math.sin(angle) * around;
        const tilt = 0.35;
        const radius = Math.min(width, height) * 0.42;
        home.x = width * 0.3 + ballX * radius;
        home.y = (up * Math.cos(tilt) - ballZ * Math.sin(tilt)) * radius;
        home.z = (up * Math.sin(tilt) + ballZ * Math.cos(tilt)) * radius;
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
        ringCentre = swarmCentre(time);
        ringShape = swarmShape(time);
        const damping = Math.pow(DAMPING, steps);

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
            currentSize[i] = findHome(i, blend);

            // Spring toward home.
            const awayX = home.x - x[i];
            const awayY = home.y - y[i];
            const awayZ = home.z - z[i];
            let pushX = awayX * spring[i];
            let pushY = awayY * spring[i];
            let pushZ = awayZ * spring[i];

            // A gentle uneven drift so nothing looks rigid.
            pushX += 0.05 * Math.sin(y[i] * 0.004 + time * 0.0007);
            pushY += 0.05 * Math.sin(z[i] * 0.004 + time * 0.0006);
            pushZ += 0.05 * Math.sin(x[i] * 0.004 + time * 0.0005);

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

    function drawParticles() {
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
            const speedLevel = Math.min(SPEED_LEVELS - 1, Math.floor((speed / SPEED_FOR_FULL_COLOR) * SPEED_LEVELS));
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
        if (ripples.length >= MAX_RIPPLES) {
            ripples.shift();
        }
        ripples.push({ x: event.detail.x, y: event.detail.y, startTime: time, radius: 0, strength: 0 });
    });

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
