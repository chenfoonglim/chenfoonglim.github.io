/* ============================================================
   swarm-contact.js: the Contact shape of the particle background.

   A globe whose land is drawn in particles, turned so Perth is near
   the middle, with messages flying between cities: most come in to
   Perth or go out from it, and a message is often answered.
   When the contact form has been sent, one brighter message flies to
   Perth ('swarm-message' event, from contact-form.js). It starts from
   a random city: the visitor's real location is never looked up.

   The globe's dots are ordinary particles. The messages are drawn on
   top by draw(), because a spring would make them wobble off course.
   ============================================================ */

import { isLand } from './swarm-land-map.js';

const PERTH = { name: 'Perth', latitude: -31.95, longitude: 115.86 };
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

const LAND_SHARE = 0.88;             // of the particles; the rest are scattered thinly over the sea
const GOLDEN_ANGLE = 2.39996;

const MIDDLE_LONGITUDE = 112;         // the globe sways either side of this
const SWAY = 8;                      // degrees
const SWAY_SPEED = 0.00007;
const MIDDLE_LATITUDE = -12;         // seen from a little south of the equator

const MESSAGES_DESKTOP = 5;          // in the air at once
const MESSAGES_PHONE = 3;
const TRAIL = 0.3;                   // length of a message's tail, as a share of its journey
const TRAIL_STEPS = 22;
const LANDING_TIME = 1400;           // milliseconds the ring at the destination takes to fade
const REPLY_CHANCE = 0.6;

export function createContactShape(swarm) {
    const count = swarm.count;
    const pointX = new Float32Array(count);      // spots on a ball of radius 1
    const pointY = new Float32Array(count);      // (y points down, like the screen)
    const pointZ = new Float32Array(count);
    const onLand = new Uint8Array(count);

    const perth = placeOnBall(PERTH.latitude, PERTH.longitude);
    const cities = CITIES.map(function (city) { return placeOnBall(city.latitude, city.longitude); });

    let view = null;
    let centreX = 0;
    let centreY = 0;
    let radius = 1;
    let turnSine = 0;
    let turnCosine = 1;
    const tiltSine = Math.sin(MIDDLE_LATITUDE * Math.PI / 180);
    const tiltCosine = Math.cos(MIDDLE_LATITUDE * Math.PI / 180);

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
        const seaCount = Math.max(1, count - landCount);
        for (let i = 0; i < count; i++) {
            const place = swarm.slot[i];
            let spot;
            if (place < landCount) {
                spot = placeOnBall(land[place * 2], land[place * 2 + 1]);
                onLand[i] = 1;
            } else {
                const n = (place - landCount) % seaCount;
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

    function layout(newView) {
        view = newView;
        radius = view.isPhone ? view.width * 0.72 : Math.min(view.width * 0.35, view.height * 0.51);
        centreX = view.width * (view.isPhone ? 0.04 : 0.33);
        centreY = view.height * (view.isPhone ? -0.02 : 0);
        measure();
    }

    /* On wide screens: moves the globe so Perth shows just right of the form. */
    function measure() {
        const form = document.getElementById('contact-form');
        if (view.isPhone || !form) {
            return;
        }
        const formEdge = form.getBoundingClientRect().right;
        if (view.width - formEdge < 170) {
            return;
        }
        const wanted = Math.min(formEdge + 120, view.width - 90) - view.width / 2;
        update(0);                                   // the middle of the sway
        turn(perth.x, perth.y, perth.z, turned);
        const perspective = view.cameraDistance / (view.cameraDistance + turned.z * radius);
        centreX = wanted / perspective - turned.x * radius;
    }

    function update(time) {
        now = time;
        const middle = (MIDDLE_LONGITUDE + SWAY * Math.sin(time * SWAY_SPEED)) * Math.PI / 180;
        turnSine = Math.sin(middle);
        turnCosine = Math.cos(middle);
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
        turn(pointX[i], pointY[i], pointZ[i], turned);
        out.x = centreX + turned.x * radius;
        out.y = centreY + turned.y * radius;
        out.z = turned.z * radius;
        // The far side is dimmed, or its continents would muddle the near ones.
        const facing = Math.min(1, Math.max(0, 0.12 - turned.z * 1.4));
        const landSize = 1.55 + swarm.particleSize[i] * 0.25;
        out.size = onLand[i] ? 0.35 + (landSize - 0.35) * facing : 0.4 + 0.5 * facing;
        out.light = onLand[i] ? (view.isPhone ? 0.2 : 0.36) * facing : 0;
        out.firm = 0.7;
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

    function launchMessages() {
        const limit = view.isPhone ? MESSAGES_PHONE : MESSAGES_DESKTOP;
        if (visitorMessages > 0) {
            visitorMessages -= 1;
            sendMessage(nearestSideCity(), perth, true, false);
        }
        if (now < nextLaunch || messages.length >= limit) {
            return;
        }
        nextLaunch = now + 500 + Math.random() * 1300;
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

    function toScreen(x, y, z) {
        turn(x, y, z, turned);
        const perspective = view.cameraDistance / (view.cameraDistance + turned.z * radius);
        spot.x = view.width / 2 + (centreX + turned.x * radius) * perspective;
        spot.y = view.height / 2 + (centreY + turned.y * radius) * perspective;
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
        if (view.isPhone) {
            return;                                  // it would sit under the contact cards
        }
        context.font = '400 13px Jost, sans-serif';
        context.textAlign = 'right';
        context.textBaseline = 'middle';
        context.fillStyle = colors.text(0.8 * presence);
        context.fillText(PERTH.name, spot.x - 13, spot.y + 1);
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
