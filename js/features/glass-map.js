/* ============================================================
   glass-map.js: draws the "displacement map" that tells an SVG
   filter how to bend an image near a rounded edge, like light
   through thick glass. Plain grey in the middle; near the edge the
   colour says "take this pixel from a bit further inside".

   Shared by glass-refraction.js (the glass cards, Chrome and Edge)
   and lens-view.js (the nav lens, every browser). Kept in its own
   file so a browser holding an older cached copy of either of those
   can't end up with a missing import.
   ============================================================ */

const MAP_RESOLUTION = 0.5;       // draw the map at half size; it's stretched to fit

/* Draws the displacement map and returns it as a data: URL.
   Red = sideways shift, green = up/down shift, 128 = no shift. */
export function drawDisplacementMap(width, height, cornerRadius, edgeWidth) {
    const mapWidth = Math.max(2, Math.round(width * MAP_RESOLUTION));
    const mapHeight = Math.max(2, Math.round(height * MAP_RESOLUTION));
    const radius = cornerRadius * MAP_RESOLUTION;
    const edge = edgeWidth * MAP_RESOLUTION;
    const halfWidth = mapWidth / 2;
    const halfHeight = mapHeight / 2;

    const canvas = document.createElement('canvas');
    canvas.width = mapWidth;
    canvas.height = mapHeight;
    const context = canvas.getContext('2d');
    const image = context.createImageData(mapWidth, mapHeight);
    const pixels = image.data;

    for (let y = 0; y < mapHeight; y++) {
        for (let x = 0; x < mapWidth; x++) {
            // Position relative to the centre.
            const fromCentreX = x + 0.5 - halfWidth;
            const fromCentreY = y + 0.5 - halfHeight;

            // Distance from this pixel to the rounded-rectangle edge (positive = inside).
            const cornerX = Math.abs(fromCentreX) - (halfWidth - radius);
            const cornerY = Math.abs(fromCentreY) - (halfHeight - radius);
            const outsideDistance = Math.hypot(Math.max(cornerX, 0), Math.max(cornerY, 0));
            const insideDistance = Math.min(Math.max(cornerX, cornerY), 0);
            const distanceToEdge = -(outsideDistance + insideDistance - radius);

            let shiftX = 0;
            let shiftY = 0;
            if (distanceToEdge >= 0 && distanceToEdge < edge) {
                // Direction pointing out through the nearest edge.
                let directionX;
                let directionY;
                if (cornerX > 0 && cornerY > 0) {
                    const length = Math.hypot(cornerX, cornerY) || 1;
                    directionX = cornerX / length;
                    directionY = cornerY / length;
                } else if (cornerX > cornerY) {
                    directionX = 1;
                    directionY = 0;
                } else {
                    directionX = 0;
                    directionY = 1;
                }
                if (fromCentreX < 0) directionX = -directionX;
                if (fromCentreY < 0) directionY = -directionY;

                // Strongest right at the edge, easing to nothing at the inner limit.
                const closeness = 1 - distanceToEdge / edge;
                const amount = closeness * closeness * (3 - 2 * closeness);

                // Point inward: sample the background from further inside.
                shiftX = -directionX * amount;
                shiftY = -directionY * amount;
            }

            const index = (y * mapWidth + x) * 4;
            pixels[index] = 128 + shiftX * 127;        // red: sideways
            pixels[index + 1] = 128 + shiftY * 127;    // green: up/down
            pixels[index + 2] = 128;
            pixels[index + 3] = 255;
        }
    }

    context.putImageData(image, 0, 0);
    return canvas.toDataURL();
}
