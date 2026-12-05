import {assertDeepEqual} from './assert.js';
import {layoutCards} from '../../extension/lib/placement.js';

const mon = {x: 0, y: 0, width: 2560, height: 1600};

export const tests = {
    'top-right anchors right edge': () =>
        assertDeepEqual(layoutCards(mon, 2, [{id: 'a', corner: 'top-right', offsetX: 24, offsetY: 64, width: 440, height: 300}]).get('a'), {x: 2072, y: 128}),
    'second card in same corner stacks below with gap': () => {
        const r = layoutCards(mon, 2, [
            {id: 'a', corner: 'top-left', offsetX: 24, offsetY: 64, width: 440, height: 300},
            {id: 'b', corner: 'top-left', offsetX: 24, offsetY: 64, width: 440, height: 200}]);
        assertDeepEqual(r.get('b'), {x: 48, y: 128 + 300 + 24});
    },
    'bottom-left stacks upward': () => {
        const r = layoutCards(mon, 1, [{id: 'a', corner: 'bottom-left', offsetX: 10, offsetY: 10, width: 100, height: 50}]);
        assertDeepEqual(r.get('a'), {x: 10, y: 1540});
    },
    'second bottom-right card goes above the first': () => {
        const r = layoutCards(mon, 1, [
            {id: 'a', corner: 'bottom-right', offsetX: 10, offsetY: 10, width: 100, height: 50},
            {id: 'b', corner: 'bottom-right', offsetX: 10, offsetY: 10, width: 100, height: 40}]);
        assertDeepEqual(r.get('b'), {x: 2450, y: 1600 - 10 - 50 - 12 - 40});
    },
    'corners stack independently': () => {
        const r = layoutCards(mon, 1, [
            {id: 'a', corner: 'top-left', offsetX: 0, offsetY: 0, width: 10, height: 10},
            {id: 'b', corner: 'top-right', offsetX: 0, offsetY: 0, width: 10, height: 10}]);
        assertDeepEqual(r.get('b'), {x: 2550, y: 0});
    },
    'monitor offset respected': () =>
        assertDeepEqual(layoutCards({x: 100, y: 50, width: 1000, height: 800}, 1,
            [{id: 'a', corner: 'top-left', offsetX: 0, offsetY: 0, width: 10, height: 10}]).get('a'), {x: 100, y: 50}),
    'card pushed off-screen is kept on the monitor': () =>
        assertDeepEqual(layoutCards(mon, 1, [{id: 'a', corner: 'top-left', offsetX: 5000, offsetY: -40, width: 100, height: 50}]).get('a'), {x: 2460, y: 0}),
    'fractional scale rounds': () =>
        assertDeepEqual(layoutCards(mon, 1.25, [{id: 'a', corner: 'top-left', offsetX: 3, offsetY: 3, width: 10, height: 10}]).get('a'), {x: 4, y: 4}),
};
