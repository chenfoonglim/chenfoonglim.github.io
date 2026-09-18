(() => {
    const supportsMotion = window.matchMedia('(prefers-reduced-motion: no-preference)');
    const hasFinePointer = window.matchMedia('(pointer: fine)');

    if (!supportsMotion.matches || !hasFinePointer.matches) return;

    const targets = [
        {
            section: document.querySelector('#home'),
            host: document.querySelector('#home .stickySvg'),
            source: document.querySelector('#home .stickySvg > svg'),
            placement: 'home'
        },
        {
            section: document.querySelector('#portfolio'),
            host: document.querySelector('#portfolio .blobSpace'),
            source: document.querySelector('#portfolio .stickyBlobSVG'),
            placement: 'section'
        },
        {
            section: document.querySelector('#contact'),
            host: document.querySelector('#contact .blobSpace'),
            source: document.querySelector('#contact .stickyBlobSVG'),
            placement: 'section'
        }
    ];

    const createBlob = ({ section, host, source, placement }) => {
        if (!section || !host || !source || source.getClientRects().length === 0) return null;

        const blob = document.createElement('div');
        blob.className = 'gooBlob';
        blob.setAttribute('aria-hidden', 'true');

        const drift = document.createElement('div');
        drift.className = 'gooBlobDrift';

        const blur = document.createElement('div');
        blur.className = 'gooBlobBlur';

        const field = document.createElement('div');
        field.className = 'gooBlobField';

        for (let index = 0; index < 5; index += 1) {
            const node = document.createElement('i');
            node.className = 'gooBlobNode';
            field.appendChild(node);
        }

        const satellites = [];
        const cursorCluster = [
            { x: 0, y: 0 },
            { x: -8, y: 5 },
            { x: 7, y: -7 },
            { x: 9, y: 8 }
        ];

        for (let index = 0; index < 4; index += 1) {
            const element = document.createElement('i');
            element.className = 'gooBlobNode gooBlobSatellite';
            field.appendChild(element);
            satellites.push({
                element,
                x: 0,
                y: 0,
                velocityX: 0,
                velocityY: 0,
                following: false,
                angle: 0,
                deformation: 0,
                deformationVelocity: 0,
                cursorOffsetX: cursorCluster[index].x,
                cursorOffsetY: cursorCluster[index].y
            });
        }

        blur.appendChild(field);
        drift.appendChild(blur);
        blob.appendChild(drift);

        if (placement === 'home') {
            host.appendChild(blob);
        } else {
            host.insertBefore(blob, source);
        }

        return {
            blob,
            section,
            satellites,
            visibleRatio: 0,
            rect: null,
            captured: false
        };
    };

    const blobs = targets.map(createBlob).filter(Boolean);

    if (blobs.length !== targets.length) {
        blobs.forEach((item) => item.blob.remove());
        return;
    }

    document.body.classList.add('background-goo-ready');

    const pointer = {
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
        previousX: window.innerWidth / 2,
        previousY: window.innerHeight / 2,
        previousTime: performance.now(),
        speed: 0,
        active: false
    };

    let activeBlob = null;
    let geometryDirty = true;
    let animationFrame = null;
    let previousFrame = performance.now();

    const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));

    const writeSatellite = (satellite) => {
        satellite.element.style.setProperty('--satellite-x', `${satellite.x.toFixed(2)}px`);
        satellite.element.style.setProperty('--satellite-y', `${satellite.y.toFixed(2)}px`);
        satellite.element.style.setProperty('--droplet-angle', `${satellite.angle.toFixed(2)}deg`);

        const scaleX = 1 + satellite.deformation;
        const scaleY = satellite.deformation >= 0
            ? 1 / (1 + (satellite.deformation * 0.7))
            : 1 - (satellite.deformation * 0.8);

        satellite.element.style.setProperty('--droplet-scale-x', scaleX.toFixed(3));
        satellite.element.style.setProperty('--droplet-scale-y', scaleY.toFixed(3));
    };

    const updateDeformation = (satellite, delta, following) => {
        const speed = Math.hypot(satellite.velocityX, satellite.velocityY);

        if (speed > 0.05) {
            satellite.angle = Math.atan2(satellite.velocityY, satellite.velocityX) * (180 / Math.PI);
        }

        let targetDeformation = Math.min(0.28, speed * 0.028);

        if (!following) {
            const coreDistance = Math.hypot(satellite.x, satellite.y);
            const radialVelocity = coreDistance > 0.1
                ? ((satellite.x * satellite.velocityX) + (satellite.y * satellite.velocityY)) / coreDistance
                : 0;

            if (coreDistance < 110 && radialVelocity < -0.18) {
                const impact = (1 - (coreDistance / 110)) * Math.min(1, Math.abs(radialVelocity) / 1.5);
                targetDeformation = -0.22 * impact;
            }
        }

        satellite.deformationVelocity += (targetDeformation - satellite.deformation) * 0.34 * delta;
        satellite.deformationVelocity *= Math.pow(0.72, delta);
        satellite.deformation += satellite.deformationVelocity * delta;
        satellite.deformation = clamp(satellite.deformation, -0.18, 0.28);
    };

    const resetBlob = (blob) => {
        blob.captured = false;
        blob.satellites.forEach((satellite) => {
            satellite.x = 0;
            satellite.y = 0;
            satellite.velocityX = 0;
            satellite.velocityY = 0;
            satellite.following = false;
            satellite.angle = 0;
            satellite.deformation = 0;
            satellite.deformationVelocity = 0;
            writeSatellite(satellite);
        });
    };

    const scheduleAnimation = () => {
        if (animationFrame === null && !document.hidden) {
            previousFrame = performance.now();
            animationFrame = requestAnimationFrame(animate);
        }
    };

    const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
            const blob = blobs.find((item) => item.section === entry.target);
            if (blob) blob.visibleRatio = entry.intersectionRatio;
        });

        const nextBlob = blobs.reduce((best, blob) => (
            !best || blob.visibleRatio > best.visibleRatio ? blob : best
        ), null);
        const visibleBlob = nextBlob && nextBlob.visibleRatio > 0.01 ? nextBlob : null;

        if (visibleBlob !== activeBlob) {
            if (activeBlob) {
                resetBlob(activeBlob);
                activeBlob.blob.classList.remove('is-active');
            }

            activeBlob = visibleBlob;

            if (activeBlob) activeBlob.blob.classList.add('is-active');
        }

        geometryDirty = true;
        scheduleAnimation();
    }, { threshold: [0, 0.15, 0.35, 0.6, 0.85] });

    blobs.forEach((blob) => observer.observe(blob.section));

    window.addEventListener('pointermove', (event) => {
        const now = performance.now();
        const elapsed = Math.max(8, now - pointer.previousTime);
        const travelled = Math.hypot(event.clientX - pointer.previousX, event.clientY - pointer.previousY);
        const instantSpeed = travelled / elapsed;

        pointer.speed += (instantSpeed - pointer.speed) * 0.58;
        pointer.x = event.clientX;
        pointer.y = event.clientY;
        pointer.previousX = event.clientX;
        pointer.previousY = event.clientY;
        pointer.previousTime = now;
        pointer.active = true;
        scheduleAnimation();
    }, { passive: true });

    document.documentElement.addEventListener('pointerleave', () => {
        pointer.active = false;
        if (activeBlob) activeBlob.captured = false;
        scheduleAnimation();
    });

    window.addEventListener('scroll', () => {
        geometryDirty = true;
        scheduleAnimation();
    }, { passive: true });

    window.addEventListener('resize', () => {
        geometryDirty = true;
        scheduleAnimation();
    }, { passive: true });

    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) scheduleAnimation();
    });

    const satelliteCountForSpeed = (speed) => {
        if (speed < 0.025) return 0;
        if (speed < 0.25) return 4;
        if (speed < 0.48) return 3;
        if (speed < 0.78) return 2;
        if (speed < 1.25) return 1;
        return 0;
    };

    function animate(now) {
        animationFrame = null;

        if (!activeBlob || document.hidden) return;

        const delta = Math.min(1.8, (now - previousFrame) / 16.667);
        previousFrame = now;

        if (geometryDirty || !activeBlob.rect) {
            activeBlob.rect = activeBlob.blob.getBoundingClientRect();
            geometryDirty = false;
        }

        const rect = activeBlob.rect;
        const centreX = rect.left + rect.width * 0.43;
        const centreY = rect.top + rect.height * 0.5;
        const offsetX = pointer.x - centreX;
        const offsetY = pointer.y - centreY;
        const distance = Math.hypot(offsetX, offsetY);
        const captureRadius = Math.min(245, rect.width * 0.33);
        const releaseRadius = Math.min(380, rect.width * 0.5);
        const closeEnoughToCapture = distance < captureRadius;
        const closeEnoughToHold = distance < releaseRadius;
        const desiredCount = pointer.active ? satelliteCountForSpeed(pointer.speed) : 0;
        const currentFollowingCount = activeBlob.satellites.filter((satellite) => satellite.following).length;
        let followingCount = 0;

        if (desiredCount > 0 && closeEnoughToCapture) {
            // New liquid can only be collected beside the main mass.
            followingCount = desiredCount;
        } else if (desiredCount > 0 && closeEnoughToHold) {
            // A captured droplet gets a wider leash so it can clear the silhouette,
            // but distance cannot recruit additional pieces from the main blob.
            followingCount = Math.min(currentFollowingCount, desiredCount);
        }

        activeBlob.captured = followingCount > 0;

        const followingSatellites = activeBlob.satellites.slice(0, followingCount);
        const followerCentre = followingSatellites.reduce((centre, satellite) => ({
            x: centre.x + (satellite.x / Math.max(1, followingCount)),
            y: centre.y + (satellite.y / Math.max(1, followingCount))
        }), { x: 0, y: 0 });

        let everythingSettled = true;
        let followersSettled = true;

        activeBlob.satellites.forEach((satellite, index) => {
            const shouldFollow = index < followingCount;

            updateDeformation(satellite, delta, shouldFollow);

            if (shouldFollow) {
                // Cursor-owned pieces share one attraction well. Their small offsets make
                // an overlapping lump instead of placing equally spaced beads on a line.
                const targetX = offsetX + satellite.cursorOffsetX;
                const targetY = offsetY + satellite.cursorOffsetY;
                const cursorGravity = 0.022 + (index * 0.0007);
                const cursorDamping = 0.78 - (index * 0.012);
                const cohesionGravity = 0.018;

                satellite.velocityX += (targetX - satellite.x) * cursorGravity * delta;
                satellite.velocityY += (targetY - satellite.y) * cursorGravity * delta;
                satellite.velocityX += (followerCentre.x - satellite.x) * cohesionGravity * delta;
                satellite.velocityY += (followerCentre.y - satellite.y) * cohesionGravity * delta;
                satellite.velocityX *= Math.pow(cursorDamping, delta);
                satellite.velocityY *= Math.pow(cursorDamping, delta);
                satellite.velocityX = clamp(satellite.velocityX, -18, 18);
                satellite.velocityY = clamp(satellite.velocityY, -18, 18);
                satellite.x += satellite.velocityX * delta;
                satellite.y += satellite.velocityY * delta;
                satellite.following = true;

                const followerSettled = Math.abs(targetX - satellite.x) < 0.16 &&
                    Math.abs(targetY - satellite.y) < 0.16;
                followersSettled = followersSettled && followerSettled;
                everythingSettled = false;
            } else {
                // The main mass is the stronger gravity well. Low damping lets the
                // released liquid ease and wobble home instead of snapping into place.
                const wasFollowing = satellite.following;
                const coreGravity = 0.001 + (index * 0.00008);
                const coreDamping = 0.94 - (index * 0.003);

                satellite.following = false;

                if (wasFollowing) {
                    satellite.velocityX *= 0.22;
                    satellite.velocityY *= 0.22;
                }

                satellite.velocityX += -satellite.x * coreGravity * delta;
                satellite.velocityY += -satellite.y * coreGravity * delta;
                satellite.velocityX *= Math.pow(coreDamping, delta);
                satellite.velocityY *= Math.pow(coreDamping, delta);
                satellite.x += satellite.velocityX * delta;
                satellite.y += satellite.velocityY * delta;

                const settled = Math.abs(satellite.x) < 0.18 &&
                    Math.abs(satellite.y) < 0.18 &&
                    Math.abs(satellite.velocityX) < 0.025 &&
                    Math.abs(satellite.velocityY) < 0.025 &&
                    Math.abs(satellite.deformation) < 0.01 &&
                    Math.abs(satellite.deformationVelocity) < 0.01;

                if (settled) {
                    satellite.x = 0;
                    satellite.y = 0;
                    satellite.velocityX = 0;
                    satellite.velocityY = 0;
                } else {
                    everythingSettled = false;
                }

                if (wasFollowing) everythingSettled = false;
            }

            writeSatellite(satellite);
        });

        pointer.speed *= Math.pow(0.96, delta);

        if (!activeBlob.captured && everythingSettled) {
            resetBlob(activeBlob);
            return;
        }

        if (activeBlob.captured && followersSettled && pointer.speed < 0.025) return;

        animationFrame = requestAnimationFrame(animate);
    }
})();
