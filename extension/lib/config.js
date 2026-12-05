// Widget instances, stored as a JSON array in the GSettings key `widgets`.
// Loading never throws: bad entries are skipped or repaired, with a warning each.
import {CORNERS, optionValueOk} from './manifest.js';

const DEFAULT_OFFSET_X = 24;
const DEFAULT_OFFSET_Y = 64;

function defaultCorner(manifest) {
    return CORNERS.includes(manifest.defaultCorner) ? manifest.defaultCorner : 'top-left';
}

function normalizeOptions(manifest, raw) {
    const given = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const options = {};
    for (const opt of manifest.options ?? []) {
        let value = given[opt.key];
        if (!optionValueOk(opt, value))
            value = opt.default;
        if (opt.type === 'int') {
            if (Number.isInteger(opt.min))
                value = Math.max(opt.min, value);
            if (Number.isInteger(opt.max))
                value = Math.min(opt.max, value);
        }
        options[opt.key] = value;
    }
    return options;
}

function normalize(raw, manifest) {
    return {
        id: raw.id,
        widget: raw.widget,
        enabled: raw.enabled !== false,
        corner: CORNERS.includes(raw.corner) ? raw.corner : defaultCorner(manifest),
        offsetX: Number.isFinite(raw.offsetX) ? Math.round(raw.offsetX) : DEFAULT_OFFSET_X,
        offsetY: Number.isFinite(raw.offsetY) ? Math.round(raw.offsetY) : DEFAULT_OFFSET_Y,
        options: normalizeOptions(manifest, raw.options),
    };
}

export function loadInstances(jsonText, manifests) {
    const warnings = [];
    let data;
    try {
        data = JSON.parse(jsonText);
    } catch (e) {
        return {instances: [], warnings: [`widgets setting is not valid JSON: ${e.message}`]};
    }
    if (!Array.isArray(data))
        return {instances: [], warnings: ['widgets setting is not a JSON array']};

    const instances = [];
    const seen = new Set();
    for (const raw of data) {
        if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id) {
            warnings.push('skipped a widget entry without an id');
            continue;
        }
        const manifest = manifests.get(raw.widget);
        if (!manifest) {
            warnings.push(`skipped ${raw.id}: unknown widget "${raw.widget}"`);
            continue;
        }
        if (seen.has(raw.id)) {
            warnings.push(`skipped ${raw.id}: id used twice`);
            continue;
        }
        seen.add(raw.id);
        instances.push(normalize(raw, manifest));
    }
    return {instances, warnings};
}

export function defaultInstance(manifest, n = 1) {
    return normalize({id: `${manifest.id}-${n}`, widget: manifest.id}, manifest);
}

export function serializeInstances(instances) {
    return JSON.stringify(instances);
}

// Smallest n >= 1 such that `${widgetId}-${n}` is not used by any instance.
export function nextInstanceNumber(instances, widgetId) {
    const used = new Set(instances.map(i => i.id));
    let n = 1;
    while (used.has(`${widgetId}-${n}`))
        n++;
    return n;
}
