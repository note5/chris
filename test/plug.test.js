import test from 'node:test';
import assert from 'node:assert/strict';
import { without, fitted } from '../app/plug.js';

test('the opening of the home page shows the same voltages as the article', () => {
  assert.deepEqual([Math.round(without.peak.v), Math.round(fitted.peak.v)], [39, 26]); // site.js says these two numbers
});
