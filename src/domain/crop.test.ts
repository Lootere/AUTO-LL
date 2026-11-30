import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampOffset,
  estimateDataUrlBytes,
  getAspectRatioValue,
  getOutputDimensions,
} from './crop';

test('computes aspect ratios and output dimensions for LL photo presets', () => {
  assert.equal(getAspectRatioValue('1:1'), 1);
  assert.equal(getAspectRatioValue('3:4'), 0.75);
  assert.deepEqual(getOutputDimensions('3:4', 480), { width: 360, height: 480 });
  assert.deepEqual(getOutputDimensions('1:1', 480), { width: 480, height: 480 });
});

test('clamps pan offsets strictly within zoomed image bounds', () => {
  assert.equal(clampOffset(500, 600, 300), 150);
  assert.equal(clampOffset(-500, 600, 300), -150);
  assert.equal(clampOffset(25, 300, 300), 0);
});

test('estimates base64 data URL byte size accurately', () => {
  const sample = 'data:image/jpeg;base64,' + 'A'.repeat(400);
  assert.equal(estimateDataUrlBytes(sample), 300);
  assert.equal(estimateDataUrlBytes('invalid'), 0);
});
