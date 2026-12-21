import test from 'node:test';
import assert from 'node:assert/strict';
import { createRepaintGate, lightStep } from '../src/render/passes/repaint-gate.js';

test('a layer is painted once, then only when its inputs change', () => {
  const gate = createRepaintGate();
  assert.equal(gate.needs('wrap', 'look', true, false), true);
  assert.equal(gate.needs('wrap', 'look', true, false), false);
  assert.equal(gate.needs('wrap', 'look', false, false), true);
  assert.equal(gate.needs('wrap', 'look', true, false), true);
});

test('layers are tracked separately and all repaint after a reset', () => {
  const gate = createRepaintGate();
  gate.needs('wrap', 'look');
  assert.equal(gate.needs('shadows', 'look'), true);
  gate.reset();
  assert.equal(gate.needs('wrap', 'look'), true);
  assert.equal(gate.needs('shadows', 'look'), true);
});

test('invisible shimmer is ignored but a real flicker is not', () => {
  assert.equal(lightStep(1.006), lightStep(0.994));
  assert.notEqual(lightStep(0.95), lightStep(1));
});
