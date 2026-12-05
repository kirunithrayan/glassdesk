import {assertEqual, assertDeepEqual, assertTrue} from './assert.js';
import {validateManifest} from '../../extension/lib/manifest.js';
import {loadInstances, defaultInstance, serializeInstances, nextInstanceNumber} from '../../extension/lib/config.js';

const M = new Map([['metrics', {id: 'metrics', name: 'Metrics', description: '', defaultCorner: 'top-left', width: 220,
    options: [
        {key: 'interval', type: 'int', default: 2, min: 1, max: 60, label: 'x'},
        {key: 'show-cpu', type: 'bool', default: true, label: 'x'},
        {key: 'unit', type: 'choice', default: 'c', choices: ['c', 'f'], label: 'x'},
    ]}]]);

export const tests = {
    'manifest without id is invalid': () => assertTrue(!validateManifest({name: 'x', options: []}).ok),
    'good manifest is valid': () => assertTrue(validateManifest(M.get('metrics')).ok),
    'manifest with unknown option type is invalid': () =>
        assertTrue(!validateManifest({id: 'a', name: 'A', options: [{key: 'k', type: 'float', default: 1}]}).ok),
    'manifest choice default not in choices is invalid': () =>
        assertTrue(!validateManifest({id: 'a', name: 'A', options: [{key: 'k', type: 'choice', default: 'z', choices: ['a']}]}).ok),
    'corrupt JSON gives no instances and a warning': () => {
        const r = loadInstances('{nope', M);
        assertEqual(r.instances.length, 0);
        assertEqual(r.warnings.length, 1);
    },
    'non-array JSON gives no instances and a warning': () => {
        const r = loadInstances('{"a":1}', M);
        assertEqual(r.instances.length, 0);
        assertEqual(r.warnings.length, 1);
    },
    'unknown widget skipped, others kept': () => {
        const r = loadInstances('[{"id":"a","widget":"nope"},{"id":"m","widget":"metrics"}]', M);
        assertDeepEqual(r.instances.map(i => i.id), ['m']);
        assertEqual(r.warnings.length, 1);
    },
    'duplicate id skipped with a warning': () => {
        const r = loadInstances('[{"id":"m","widget":"metrics"},{"id":"m","widget":"metrics"}]', M);
        assertEqual(r.instances.length, 1);
        assertEqual(r.warnings.length, 1);
    },
    'missing options filled from defaults': () =>
        assertEqual(loadInstances('[{"id":"m","widget":"metrics"}]', M).instances[0].options.interval, 2),
    'out-of-range int clamped': () =>
        assertEqual(loadInstances('[{"id":"m","widget":"metrics","options":{"interval":999}}]', M).instances[0].options.interval, 60),
    'wrong option type falls back to default': () => {
        const o = loadInstances('[{"id":"m","widget":"metrics","options":{"interval":"x","show-cpu":"yes","unit":"k"}}]', M).instances[0].options;
        assertDeepEqual([o.interval, o['show-cpu'], o.unit], [2, true, 'c']);
    },
    'unknown option keys dropped': () =>
        assertEqual(loadInstances('[{"id":"m","widget":"metrics","options":{"zzz":1}}]', M).instances[0].options.zzz, undefined),
    'bad corner falls back to manifest default': () =>
        assertEqual(loadInstances('[{"id":"m","widget":"metrics","corner":"middle"}]', M).instances[0].corner, 'top-left'),
    'bad offsets fall back to 24/64': () => {
        const i = loadInstances('[{"id":"m","widget":"metrics","offsetX":"a","offsetY":null}]', M).instances[0];
        assertDeepEqual([i.offsetX, i.offsetY], [24, 64]);
    },
    'enabled defaults to true, false kept': () => {
        const r = loadInstances('[{"id":"a","widget":"metrics"},{"id":"b","widget":"metrics","enabled":false}]', M);
        assertDeepEqual(r.instances.map(i => i.enabled), [true, false]);
    },
    'defaultInstance numbering': () => assertEqual(defaultInstance(M.get('metrics'), 3).id, 'metrics-3'),
    'next instance number fills from 1': () => assertEqual(nextInstanceNumber([], 'metrics'), 1),
    'next instance number skips used ids': () =>
        assertEqual(nextInstanceNumber([{id: 'metrics-1'}, {id: 'metrics-3'}, {id: 'command-2'}], 'metrics'), 2),
    'round trip': () => {
        const i = [defaultInstance(M.get('metrics'))];
        assertDeepEqual(loadInstances(serializeInstances(i), M).instances, i);
    },
};
