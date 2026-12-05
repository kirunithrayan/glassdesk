// Widget manifest validation. A manifest describes a widget and its options (see docs/writing-a-widget.md).

export const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
export const OPTION_TYPES = ['int', 'string', 'bool', 'choice'];

// True when value is a valid value for the option (ignoring int range, which is clamped instead).
export function optionValueOk(opt, value) {
    switch (opt.type) {
    case 'int': return Number.isInteger(value);
    case 'string': return typeof value === 'string';
    case 'bool': return typeof value === 'boolean';
    case 'choice': return Array.isArray(opt.choices) && opt.choices.includes(value);
    default: return false;
    }
}

export function validateManifest(obj) {
    const errors = [];
    if (!obj || typeof obj !== 'object')
        return {ok: false, errors: ['manifest is not an object']};
    if (typeof obj.id !== 'string' || !/^[a-z0-9-]+$/.test(obj.id))
        errors.push('id must be lowercase letters, digits and dashes');
    if (typeof obj.name !== 'string' || !obj.name)
        errors.push('name is missing');
    if (obj.defaultCorner !== undefined && !CORNERS.includes(obj.defaultCorner))
        errors.push(`defaultCorner must be one of ${CORNERS.join(', ')}`);
    if (obj.width !== undefined && !(Number.isInteger(obj.width) && obj.width > 0))
        errors.push('width must be a positive integer');
    if (!Array.isArray(obj.options)) {
        errors.push('options must be an array');
    } else {
        const keys = new Set();
        for (const opt of obj.options) {
            const key = opt?.key;
            if (typeof key !== 'string' || !key) {
                errors.push('option without a key');
                continue;
            }
            if (keys.has(key))
                errors.push(`option ${key} appears twice`);
            keys.add(key);
            if (!OPTION_TYPES.includes(opt.type)) {
                errors.push(`option ${key}: unknown type ${opt.type}`);
                continue;
            }
            if (opt.type === 'choice' && !(Array.isArray(opt.choices) && opt.choices.length))
                errors.push(`option ${key}: choices missing`);
            else if (!optionValueOk(opt, opt.default))
                errors.push(`option ${key}: default does not fit its type`);
        }
    }
    return {ok: errors.length === 0, errors};
}
