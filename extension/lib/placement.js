// Card placement: anchors each card to a monitor corner and stacks cards that share a corner.
// Offsets and gap are logical pixels (multiplied by scale); sizes and the monitor are physical pixels.

function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(v, Math.max(lo, hi)));
}

export function layoutCards(monitor, scale, cards, gap = 12) {
    const result = new Map();
    const next = new Map(); // corner -> y edge for the next card (top: its top, bottom: its bottom)
    for (const card of cards) {
        const right = card.corner.endsWith('right');
        const bottom = card.corner.startsWith('bottom');
        const offX = card.offsetX * scale;
        const offY = card.offsetY * scale;

        let x = right ? monitor.x + monitor.width - offX - card.width : monitor.x + offX;
        let y;
        if (!bottom) {
            y = next.has(card.corner) ? next.get(card.corner) : monitor.y + offY;
            next.set(card.corner, y + card.height + gap * scale);
        } else {
            const edge = next.has(card.corner) ? next.get(card.corner) : monitor.y + monitor.height - offY;
            y = edge - card.height;
            next.set(card.corner, y - gap * scale);
        }

        x = clamp(x, monitor.x, monitor.x + monitor.width - card.width);
        y = clamp(y, monitor.y, monitor.y + monitor.height - card.height);
        result.set(card.id, {x: Math.round(x), y: Math.round(y)});
    }
    return result;
}
