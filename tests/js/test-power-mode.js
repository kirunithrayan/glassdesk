import {assertEqual} from './assert.js';
import {modeLabel, modeIcon, ppdProfileFor, ppdProfileToSet} from '../../extension/lib/power-mode-logic.js';

export const tests = {
    'labels': () => {
        assertEqual(modeLabel('low-power'), 'Power Saver');
        assertEqual(modeLabel('quiet'), 'Quiet');
        assertEqual(modeLabel('balanced'), 'Balanced');
        assertEqual(modeLabel('performance'), 'Performance');
        assertEqual(modeLabel('balanced-performance'), 'Balanced Performance');
        assertEqual(modeLabel(''), 'Unknown');
    },
    'icons': () => {
        assertEqual(modeIcon('quiet'), 'power-profile-power-saver-symbolic');
        assertEqual(modeIcon('low-power'), 'power-profile-power-saver-symbolic');
        assertEqual(modeIcon('cool'), 'power-profile-power-saver-symbolic');
        assertEqual(modeIcon('max-power'), 'power-profile-performance-symbolic');
        assertEqual(modeIcon('balanced-performance'), 'power-profile-performance-symbolic');
        assertEqual(modeIcon('balanced'), 'power-profile-balanced-symbolic');
        assertEqual(modeIcon('custom'), 'power-profile-balanced-symbolic');
    },
    'ppd profile mapping': () => {
        assertEqual(ppdProfileFor('low-power'), 'power-saver');
        assertEqual(ppdProfileFor('balanced'), 'balanced');
        assertEqual(ppdProfileFor('performance'), 'performance');
        assertEqual(ppdProfileFor('quiet'), null);
    },
    'ppd write only when needed': () => {
        assertEqual(ppdProfileToSet('performance', 'power-saver'), 'performance');
        assertEqual(ppdProfileToSet('performance', 'performance'), null);
        assertEqual(ppdProfileToSet('quiet', 'balanced'), null);
        assertEqual(ppdProfileToSet('balanced', null), null);
    },
};
