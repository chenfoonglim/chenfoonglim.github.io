/* ============================================================
   springs.js: small spring helpers for bouncy, jelly-like motion
   (the same feel as the nav lens, js/features/nav-lens.js).

   A spring pulls a value toward a target. Stiffness is how hard it
   pulls, damping how quickly the bounce dies down (less damping =
   more wobble).

   animate(step) runs step(seconds) every frame, in small fixed
   steps so it behaves the same on any screen refresh rate, until
   step returns false (everything has settled).
   ============================================================ */

/* One spring step: returns the new [value, velocity]. */
export function spring(value, velocity, target, settings, seconds) {
    const force = settings.stiffness * (target - value) - settings.damping * velocity;
    velocity += force * seconds;
    return [value + velocity * seconds, velocity];
}

/* Runs step(seconds) each frame until it returns false. Returns a
   function that stops it early. */
export function animate(step) {
    let lastTime = performance.now();
    let frame = requestAnimationFrame(tick);

    function tick(now) {
        let remaining = Math.min((now - lastTime) / 1000, 0.05);
        lastTime = now;
        let moving = true;
        while (remaining > 0 && moving) {
            const seconds = Math.min(remaining, 1 / 120);
            remaining -= seconds;
            moving = step(seconds) !== false;
        }
        frame = moving ? requestAnimationFrame(tick) : 0;
    }

    return function stop() {
        cancelAnimationFrame(frame);
        frame = 0;
    };
}

/* True when a spring is close enough to its target to stop. */
export function isSettled(value, velocity, target) {
    return Math.abs(value - target) < 0.001 && Math.abs(velocity) < 0.01;
}
