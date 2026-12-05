// Tiny assertion helpers for the gjs unit tests (no external test framework).

export class AssertionError extends Error {}

function show(v) {
    try {
        return JSON.stringify(v);
    } catch {
        return String(v);
    }
}

export function assertEqual(actual, expected, msg = '') {
    if (actual !== expected)
        throw new AssertionError(`${msg ? `${msg}: ` : ''}expected ${show(expected)}, got ${show(actual)}`);
}

export function assertDeepEqual(actual, expected, msg = '') {
    if (show(actual) !== show(expected))
        throw new AssertionError(`${msg ? `${msg}: ` : ''}expected ${show(expected)}, got ${show(actual)}`);
}

export function assertTrue(value, msg = '') {
    if (!value)
        throw new AssertionError(msg || `expected a true value, got ${show(value)}`);
}

export function assertThrows(fn, msg = '') {
    try {
        fn();
    } catch {
        return;
    }
    throw new AssertionError(msg || 'expected the function to throw');
}
