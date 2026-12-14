/* ============================================================
   swarm-contact.js: the Contact shape of the particle background.

   A globe whose land is drawn in particles, turned so Perth is near
   the middle, with messages flying between cities: most come in to
   Perth or go out from it, and a message is often answered.
   Wide screens: the globe is big, with Perth just right of the form, and
   envelopes float in the space left of it. Now and then one sends a
   letter across to Perth. Narrower screens have no room beside the form:
   there the whole globe sits above the heading (css/sections/contact.css
   makes the space) and there are no envelopes.
   When the contact form has been sent, one brighter message flies to
   Perth ('swarm-message' event, from contact-form.js). It starts from
   the big envelope, or else from a random city: the visitor's real
   location is never looked up.

   The dots of the globe and the envelopes are ordinary particles. The messages are drawn on
   top by draw(), because a spring would make them wobble off course.
   ============================================================ */

import { isLand } from './swarm-land-map.js';

const PERTH = { latitude: -31.95, longitude: 115.86 };
const CITIES = [
    { latitude: 3.14, longitude: 101.69 },     // Kuala Lumpur
    { latitude: 1.35, longitude: 103.82 },     // Singapore
    { latitude: 35.68, longitude: 139.69 },    // Tokyo
    { latitude: 22.32, longitude: 114.17 },    // Hong Kong
    { latitude: -33.87, longitude: 151.21 },   // Sydney
    { latitude: -36.85, longitude: 174.76 },   // Auckland
    { latitude: 28.61, longitude: 77.21 },     // Delhi
    { latitude: 25.2, longitude: 55.27 },      // Dubai
    { latitude: -33.92, longitude: 18.42 },    // Cape Town
    { latitude: -1.29, longitude: 36.82 },     // Nairobi
    { latitude: 51.51, longitude: -0.13 },     // London
    { latitude: 41.01, longitude: 28.98 },     // Istanbul
    { latitude: 37.77, longitude: -122.42 },   // San Francisco
    { latitude: 40.71, longitude: -74.01 }     // New York
];

const LAND_SHARE = 0.8;              // of the particles; the rest are scattered thinly over the sea, or draw the envelopes
const ROOM_BESIDE_FORM = 115;        // pixels needed on each side of the form for the wide layout (contact.css leaves 130 from 961px up)
const GLOBE_OVER_HEADING = 26;       // pixels the globe above the heading reaches down behind it

// The envelopes: place (share of the space left of the form, share of the window
// height), width (share of the big one) and how far they lean (radians).
const ENVELOPES = [
    { x: 0.47, y: 0.64, width: 1, lean: -0.14 },
    { x: 0.68, y: 0.37, width: 0.58, lean: 0.16 },
    { x: 0.27, y: 0.19, width: 0.36, lean: -0.1 }
];
const ENVELOPE_COLUMNS = 25;         // dots
const ENVELOPE_ROWS = 16;
const ENVELOPE_FLAP = 9;             // the row its point reaches
const ENVELOPE_LARGEST = 230;        // pixels
const GOLDEN_ANGLE = 2.39996;

const MIDDLE_LONGITUDE = 112;         // the globe sways either side of this
const SWAY = 5;                      // degrees
const SWAY_SPEED = 0.00007;
const MIDDLE_LATITUDE = -12;         // seen from a little south of the equator
const MIDDLE_LATITUDE_ABOVE = 2;     // the same for the small globe above the heading: more land in view

const MESSAGES_DESKTOP = 5;          // in the air at once
const MESSAGES_PHONE = 3;
const TRAIL = 0.3;                   // length of a message's tail, as a share of its journey
const TRAIL_STEPS = 22;
const LANDING_TIME = 1400;           // milliseconds the ring at the destination takes to fade
const REPLY_CHANCE = 0.6;
const LETTER_CHANCE = 0.16;          // of a new message coming from an envelope
const LETTER_TOP = 88;               // pixels from the top of the window, halfway

export function createContactShape(swarm) {
    const count = swarm.count;
    const pointX = new Float32Array(count);      // spots on a ball of radius 1
    const pointY = new Float32Array(count);      // (y points down, like the screen)
    const pointZ = new Float32Array(count);
    const onLand = new Uint8Array(count);
    const envelopeDots = listEnvelopeDots();
    const firstEnvelopeDot = swarm.isPhone ? count : count - envelopeDots.length;   // place numbers from here on

    const perth = placeOnBall(PERTH.latitude, PERTH.longitude);
    const cities = CITIES.map(function (city) { return placeOnBall(city.latitude, city.longitude); });

    let view = null;
    let centreX = 0;
    let centreY = 0;
    let radius = 1;
    let landSize = 1.55;
    let isAboveHeading = false;                  // the layout for narrower screens
    let restingY = 0;                            // its centreY once the section has reached the top of the window
    let sectionTop = 0;
    let envelopes = [];                          // [{ x, y, width, … }] in pixels from the middle of the screen
    let turnSine = 0;
    let turnCosine = 1;
    let tiltSine = 0;
    let tiltCosine = 1;

    let messages = [];
    let landings = [];                           // [{ place, startTime, isVisitor }]
    let nextLaunch = 0;
    let now = 0;
    let visitorMessages = 0;                     // sent, waiting to take off

    spreadOverGlobe();

    /* Even spacing over the whole ball (a "Fibonacci sphere"), keeping the
       spots on land. The ball is made dense enough for the land to use up
       its share of the particles. */
    function spreadOverGlobe() {
        const landWanted = Math.round(count * LAND_SHARE);
        const land = [];
        let total = Math.round(landWanted / 0.3);
        for (let tries = 0; tries < 6; tries++) {
            land.length = 0;
            for (let n = 0; n < total; n++) {
                const up = 1 - 2 * (n + 0.5) / total;
                const longitude = (n * GOLDEN_ANGLE * 180 / Math.PI) % 360 - 180;
                const latitude = Math.asin(up) * 180 / Math.PI;
                if (isLand(latitude, longitude)) {
                    land.push(latitude, longitude);
                }
            }
            if (Math.abs(land.length / 2 - landWanted) < landWanted * 0.01) {
                break;
            }
            total = Math.round(total * landWanted / (land.length / 2));
        }
        const landCount = land.length / 2;
        for (let i = 0; i < count; i++) {
            const place = swarm.slot[i];
            let spot;
            if (place < landCount) {
                spot = placeOnBall(land[place * 2], land[place * 2 + 1]);
                onLand[i] = 1;
            } else {
                // Two even layers: the second belongs to the dots that can become envelopes.
                const isSpare = place >= firstEnvelopeDot;
                const n = place - (isSpare ? firstEnvelopeDot : landCount);
                const seaCount = isSpare ? count - firstEnvelopeDot : firstEnvelopeDot - landCount;
                spot = placeOnBall(
                    Math.asin(1 - 2 * (n + 0.5) / seaCount) * 180 / Math.PI,
                    (n * GOLDEN_ANGLE * 180 / Math.PI) % 360 - 180
                );
            }
            pointX[i] = spot.x;
            pointY[i] = spot.y;
            pointZ[i] = spot.z;
        }
    }

    /* Each dot of every envelope: a faint sheet with a bright edge and flap. */
    function listEnvelopeDots() {
        const dots = [];
        const middle = (ENVELOPE_COLUMNS - 1) / 2;
        ENVELOPES.forEach(function (_, which) {
            for (let row = 0; row < ENVELOPE_ROWS; row++) {
                for (let column = 0; column < ENVELOPE_COLUMNS; column++) {
                    const isEdge = row === 0 || row === ENVELOPE_ROWS - 1 || column === 0 || column === ENVELOPE_COLUMNS - 1;
                    const flapRow = Math.round(ENVELOPE_FLAP * (1 - Math.abs(column - middle) / middle));
                    dots.push({
                        which: which,
                        across: column / (ENVELOPE_COLUMNS - 1) - 0.5,
                        down: (row - (ENVELOPE_ROWS - 1) / 2) / (ENVELOPE_COLUMNS - 1),
                        isLine: isEdge || row === flapRow
                    });
                }
            }
        });
        return dots;
    }

    function layout(newView) {
        view = newView;
        measure();
    }

    function measure() {
        const form = document.getElementById('contact-form');
        const title = document.querySelector('#contact .section-title');
        if (!form || !title) {
            return;
        }
        const formBox = form.getBoundingClientRect();
        sectionTop = title.closest('section').getBoundingClientRect().top + window.scrollY;
        isAboveHeading = view.width - formBox.right < ROOM_BESIDE_FORM;
        const tilt = (isAboveHeading ? MIDDLE_LATITUDE_ABOVE : MIDDLE_LATITUDE) * Math.PI / 180;
        tiltSine = Math.sin(tilt);
        tiltCosine = Math.cos(tilt);
        if (isAboveHeading) {
            placeAboveHeading(title.getBoundingClientRect().top + window.scrollY - sectionTop);
        } else {
            placeBesideForm(formBox);
        }
        // Small globes get finer dots, so the land doesn't fill in.
        const dotGap = Math.sqrt(4 * Math.PI * radius * radius * 0.3 / (count * LAND_SHARE));
        landSize = Math.min(1.55, dotGap * 0.6);
    }

    function placeAboveHeading(titleTop) {
        const top = view.isPhone ? 14 : 62;          // the menu is at the top on tablets
        const bottom = titleTop + GLOBE_OVER_HEADING;
        radius = Math.min(view.width * 0.38, (bottom - top) / 2);
        centreX = 0;
        restingY = bottom - radius - view.height / 2;
        envelopes = [];
    }

    /* Puts the globe where Perth shows just right of the form, and the envelopes left of it. */
    function placeBesideForm(formBox) {
        radius = Math.min(view.width * 0.35, view.height * 0.51);
        restingY = 0;
        const wanted = Math.min(formBox.right + 105, view.width - 60) - view.width / 2;
        update(0);                                   // the middle of the sway
        turn(perth.x, perth.y, perth.z, turned);
        const perspective = view.cameraDistance / (view.cameraDistance + turned.z * radius);
        centreX = wanted / perspective - turned.x * radius;

        const largest = Math.min(formBox.left * 0.56, ENVELOPE_LARGEST);
        envelopes = ENVELOPES.map(function (envelope) {
            return {
                restX: envelope.x * formBox.left - view.width / 2,
                restY: (envelope.y - 0.5) * view.height,
                width: envelope.width * largest,
                lean: envelope.lean,
                dotGap: envelope.width * largest / (ENVELOPE_COLUMNS - 1)
            };
        });
    }

    function update(time) {
        now = time;
        const middle = (MIDDLE_LONGITUDE + SWAY * Math.sin(time * SWAY_SPEED)) * Math.PI / 180;
        turnSine = Math.sin(middle);
        turnCosine = Math.cos(middle);
        // Above the heading it arrives together with the page, then stays in the window.
        centreY = restingY + (isAboveHeading ? Math.max(0, sectionTop - window.scrollY) : 0);

        // The envelopes bob and turn a little, each in its own time.
        envelopes.forEach(function (envelope, n) {
            const turn = 0.35 * Math.sin(time * 0.00042 + n * 2.1);
            const lean = envelope.lean + 0.05 * Math.sin(time * 0.00031 + n * 1.3);
            envelope.x = envelope.restX + 5 * Math.sin(time * 0.00037 + n * 1.7);
            envelope.y = envelope.restY + 11 * Math.sin(time * 0.0006 + n * 2.4);
            envelope.turnSine = Math.sin(turn);
            envelope.turnCosine = Math.cos(turn);
            envelope.leanSine = Math.sin(lean);
            envelope.leanCosine = Math.cos(lean);
        });
    }

    /* Turns a spot on the ball so the middle longitude faces the viewer.
       Afterwards z is -1 nearest the viewer and +1 at the back. */
    function turn(x, y, z, out) {
        const acrossX = x * turnCosine - z * turnSine;
        const acrossZ = -(x * turnSine + z * turnCosine);
        out.x = acrossX;
        out.y = y * tiltCosine - acrossZ * tiltSine;
        out.z = y * tiltSine + acrossZ * tiltCosine;
    }

    const turned = { x: 0, y: 0, z: 0 };

    function home(i, out) {
        if (envelopes.length > 0 && swarm.slot[i] >= firstEnvelopeDot) {
            envelopeHome(envelopeDots[swarm.slot[i] - firstEnvelopeDot], out);
            return;
        }
        turn(pointX[i], pointY[i], pointZ[i], turned);
        out.x = centreX + turned.x * radius;
        out.y = centreY + turned.y * radius;
        out.z = turned.z * radius;
        let nearer = 1;
        if (isAboveHeading) {
            // The viewer stands close on narrow screens, which would stretch a globe that isn't
            // in the middle of the window. So the engine's perspective is undone and a mild one used.
            const undo = 1 + out.z / view.cameraDistance;
            nearer = mildPerspective(turned.z) * undo;
            out.x = centreX * undo + turned.x * radius * nearer;
            out.y = centreY * undo + turned.y * radius * nearer;
        }
        // The far side is dimmed, or its continents would muddle the near ones.
        const facing = Math.min(1, Math.max(0, 0.12 - turned.z * 1.4));
        const dotSize = landSize * (1 + swarm.particleSize[i] * 0.16);
        out.size = onLand[i] ? 0.35 + (dotSize - 0.35) * facing : 0.4 + 0.5 * facing;
        out.size *= nearer;
        out.light = onLand[i] ? 0.36 * facing : 0;
        out.firm = 0.7;
    }

    /* How much bigger things at this depth (-1 = front of the globe, 1 = back) look from 7 radii away. */
    function mildPerspective(depth) {
        return 7 / (7 + depth);
    }

    function envelopeHome(dot, out) {
        const envelope = envelopes[dot.which];
        const across = dot.across * envelope.width * envelope.turnCosine;
        const down = dot.down * envelope.width;
        out.x = envelope.x + across * envelope.leanCosine - down * envelope.leanSine;
        out.y = envelope.y + across * envelope.leanSine + down * envelope.leanCosine;
        out.z = dot.across * envelope.width * envelope.turnSine;
        out.size = dot.isLine ? Math.min(3, 1 + envelope.dotGap * 0.24) : 1;
        out.light = dot.isLine ? 0.5 : 0.05;
        out.firm = 0.8;
    }

    // ── Messages ──

    function sendMessage(from, to, isVisitor, isReply) {
        // Far-apart cities: a longer flight and a higher arc.
        const closeness = Math.max(-1, Math.min(1, from.x * to.x + from.y * to.y + from.z * to.z));
        const apart = Math.acos(closeness);
        messages.push({
            from: from, to: to, apart: apart, isVisitor: isVisitor, isReply: isReply,
            startTime: now, duration: (isVisitor ? 2600 : 2200) + apart * 1300,
            height: 0.06 + apart * 0.1
        });
    }

    /* A letter flies from an envelope, in a high arc over the form, to Perth. */
    function sendLetter(envelope, isVisitor) {
        messages.push({
            envelope: envelope, to: perth, isVisitor: isVisitor, isReply: true,
            startTime: now, duration: isVisitor ? 3600 : 4200
        });
        swarm.ripple(view.width / 2 + envelope.x, view.height / 2 + envelope.y);
    }

    function launchMessages() {
        const limit = isAboveHeading ? MESSAGES_PHONE : MESSAGES_DESKTOP;
        if (visitorMessages > 0) {
            visitorMessages -= 1;
            if (envelopes.length > 0) {
                sendLetter(envelopes[0], true);
            } else {
                sendMessage(nearestSideCity(), perth, true, false);
            }
        }
        if (now < nextLaunch || messages.length >= limit) {
            return;
        }
        nextLaunch = now + 500 + Math.random() * 1300;
        if (envelopes.length > 0 && Math.random() < LETTER_CHANCE && !messages.some(function (message) { return message.envelope; })) {
            sendLetter(envelopes[Math.floor(Math.random() * envelopes.length)], false);
            return;
        }
        const city = cities[Math.floor(Math.random() * cities.length)];
        const kind = Math.random();
        if (kind < 0.45) {
            sendMessage(city, perth, false, false);
        } else if (kind < 0.8) {
            sendMessage(perth, city, false, false);
        } else {
            const other = cities[Math.floor(Math.random() * cities.length)];
            if (other !== city) {
                sendMessage(city, other, false, false);
            }
        }
    }

    /* A random city on the side facing the viewer, so a visitor's message is seen taking off. */
    function nearestSideCity() {
        const facing = cities.filter(function (city) {
            turn(city.x, city.y, city.z, turned);
            return turned.z < -0.25 && turned.x > -0.15;      // and not behind the form
        });
        const choices = facing.length > 0 ? facing : cities;
        return choices[Math.floor(Math.random() * choices.length)];
    }

    const spot = { x: 0, y: 0, hidden: false };

    /* Where a message is after `share` (0..1) of its journey, on screen. */
    function alongArc(message, share) {
        if (message.envelope) {
            alongLetterArc(message, share);
            return;
        }
        const sine = Math.sin(message.apart) || 1;
        const a = Math.sin((1 - share) * message.apart) / sine;
        const b = Math.sin(share * message.apart) / sine;
        const lift = 1 + message.height * 4 * share * (1 - share);
        toScreen(
            (message.from.x * a + message.to.x * b) * lift,
            (message.from.y * a + message.to.y * b) * lift,
            (message.from.z * a + message.to.z * b) * lift
        );
    }

    /* A curve from the envelope to Perth whose top passes between the menu and the heading. */
    function alongLetterArc(message, share) {
        toScreen(perth.x, perth.y, perth.z);
        const startY = view.height / 2 + message.envelope.y;
        const pulledTo = 2 * LETTER_TOP - (startY + spot.y) / 2;
        const a = (1 - share) * (1 - share);
        const b = 2 * share * (1 - share);
        const c = share * share;
        spot.x = a * (view.width / 2 + message.envelope.x) + b * view.width * 0.5 + c * spot.x;
        spot.y = a * startY + b * pulledTo + c * spot.y;
        spot.hidden = false;
    }

    function toScreen(x, y, z) {
        turn(x, y, z, turned);
        if (isAboveHeading) {
            spot.x = view.width / 2 + centreX + turned.x * radius * mildPerspective(turned.z);
            spot.y = view.height / 2 + centreY + turned.y * radius * mildPerspective(turned.z);
        } else {
            const perspective = view.cameraDistance / (view.cameraDistance + turned.z * radius);
            spot.x = view.width / 2 + (centreX + turned.x * radius) * perspective;
            spot.y = view.height / 2 + (centreY + turned.y * radius) * perspective;
        }
        spot.hidden = turned.z > 0 && turned.x * turned.x + turned.y * turned.y < 1;   // behind the globe
    }

    /* Draws the messages. presence (0..1) is how fully the globe has formed. */
    function draw(context, presence, colors) {
        if (presence <= 0) {
            messages = [];
            landings = [];
            return;
        }
        if (swarm.isStill) {
            drawStill(context, colors);
            return;
        }
        launchMessages();
        context.lineCap = 'round';

        messages = messages.filter(function (message) {
            const progress = (now - message.startTime) / message.duration;
            if (progress < 1) {
                const eased = progress * progress * (3 - 2 * progress);
                drawTrail(context, message, eased, presence, colors);
                return true;
            }
            landings.push({ place: message.to, startTime: now, isVisitor: message.isVisitor });
            if (message.isVisitor) {
                toScreen(message.to.x, message.to.y, message.to.z);
                swarm.ripple(spot.x, spot.y);
            } else if (!message.isReply && message.to === perth && Math.random() < REPLY_CHANCE) {
                sendMessage(perth, message.from, false, true);
            }
            return false;
        });

        landings = landings.filter(function (landing) {
            const age = (now - landing.startTime) / LANDING_TIME;
            if (age >= 1) {
                return false;
            }
            toScreen(landing.place.x, landing.place.y, landing.place.z);
            if (!spot.hidden) {
                drawRing(context, 3 + age * (landing.isVisitor ? 30 : 12), (1 - age) * (landing.isVisitor ? 0.9 : 0.5) * presence, colors);
            }
            return true;
        });
        drawPerth(context, presence, colors);
    }

    function drawTrail(context, message, head, presence, colors) {
        drawRoute(context, message, head, (message.isVisitor ? 0.3 : 0.2) * presence, colors);
        const strength = (message.isVisitor ? 1 : 0.75) * presence;
        const start = Math.max(0, head - TRAIL);
        alongArc(message, start);
        let lastX = spot.x;
        let lastY = spot.y;
        for (let n = 1; n <= TRAIL_STEPS; n++) {
            const share = n / TRAIL_STEPS;
            alongArc(message, start + (head - start) * share);
            if (!spot.hidden) {
                context.strokeStyle = colors.bright(strength * share * share);
                context.lineWidth = (message.isVisitor ? 2.2 : 1.3) * (0.4 + 0.6 * share);
                context.beginPath();
                context.moveTo(lastX, lastY);
                context.lineTo(spot.x, spot.y);
                context.stroke();
            }
            lastX = spot.x;
            lastY = spot.y;
        }
        if (!spot.hidden) {
            drawDot(context, message.isVisitor ? 3.2 : 1.9, Math.min(1, strength * 1.4), colors);
        }
    }

    /* The whole route, very faint. It draws itself as the message takes off and fades as it lands. */
    function drawRoute(context, message, head, opacity, colors) {
        const fade = Math.min(1, head * 6, (1 - head) * 4);
        context.strokeStyle = colors.bright(opacity * fade);
        context.lineWidth = 1;
        context.beginPath();
        let isDrawing = false;
        for (let n = 0; n <= 40; n++) {
            alongArc(message, n / 40);
            if (spot.hidden) {
                isDrawing = false;
            } else if (isDrawing) {
                context.lineTo(spot.x, spot.y);
            } else {
                context.moveTo(spot.x, spot.y);
                isDrawing = true;
            }
        }
        context.stroke();
    }

    function drawDot(context, size, opacity, colors) {
        context.fillStyle = colors.bright(opacity);
        context.beginPath();
        context.arc(spot.x, spot.y, size, 0, Math.PI * 2);
        context.fill();
    }

    function drawRing(context, size, opacity, colors) {
        context.strokeStyle = colors.bright(opacity);
        context.lineWidth = 1.2;
        context.beginPath();
        context.arc(spot.x, spot.y, size, 0, Math.PI * 2);
        context.stroke();
    }

    function drawPerth(context, presence, colors) {
        toScreen(perth.x, perth.y, perth.z);
        if (spot.hidden) {
            return;
        }
        drawDot(context, 2.8, 0.95 * presence, colors);
        drawRing(context, 6.5, 0.4 * presence, colors);
    }

    /* For visitors who prefer no motion: three messages, part-way there. */
    function drawStill(context, colors) {
        [0, 2, 6].forEach(function (n) {
            const apart = Math.acos(cities[n].x * perth.x + cities[n].y * perth.y + cities[n].z * perth.z);
            drawTrail(context, { from: cities[n], to: perth, apart: apart, height: 0.06 + apart * 0.1 }, 0.7, 1, colors);
        });
        drawPerth(context, 1, colors);
    }

    window.addEventListener('swarm-message', function () {
        visitorMessages += 1;
    });

    return { layout: layout, measure: measure, update: update, home: home, draw: draw };
}

/* Latitude and longitude (degrees) as a spot on a ball of radius 1. */
function placeOnBall(latitude, longitude) {
    const up = latitude * Math.PI / 180;
    const around = longitude * Math.PI / 180;
    return {
        x: Math.cos(up) * Math.sin(around),
        y: -Math.sin(up),
        z: Math.cos(up) * Math.cos(around)
    };
}
