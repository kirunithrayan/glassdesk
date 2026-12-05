import {assertEqual} from './assert.js';
import {formatOutput} from '../../extension/lib/output.js';

export const tests = {
    'trims and keeps short output': () => assertEqual(formatOutput('up 2 hours\n\n'), 'up 2 hours'),
    'cuts to 6 lines with ellipsis': () => assertEqual(formatOutput('1\n2\n3\n4\n5\n6\n7\n8'), '1\n2\n3\n4\n5\n6…'),
    'cuts to 400 chars': () => assertEqual(formatOutput('x'.repeat(1000)).length, 401),
    'empty output stays empty': () => assertEqual(formatOutput(''), ''),
    'null output is empty': () => assertEqual(formatOutput(null), ''),
};
