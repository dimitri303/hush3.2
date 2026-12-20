import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectTube } from '../src/render/crt.js';
import { createLayout } from '../src/scene/config.js';

test('CRT covers the glass with contiguous columns at room and close-up scales', () => {
  const { screen, tv } = createLayout(1920, 1080);
  const frame = { width: 216, height: 216 };
  for (const scale of [2/3, 5/6, 1, 3.5]) {
    const columns = [];
    const ctx = {
      save(){}, restore(){}, translate(){}, scale(){}, beginPath(){}, moveTo(){},
      bezierCurveTo(){}, quadraticCurveTo(){}, closePath(){}, clip(){},
      getTransform: () => ({ a: scale }),
      drawImage(_, sx, sy, sw, sh, x, y, w, h) { columns.push({sx, sw, x, y, w, h}); },
    };
    projectTube(ctx, screen, frame);
    let source = 0, dest = screen.x;
    for (const col of columns) {
      assert.equal(col.sx, source);
      assert.ok(Math.abs(col.x - dest) < 1e-6);
      source += col.sw;
      dest += col.w;
    }
    assert.equal(source, frame.width);
    assert.ok(Math.abs(dest - screen.x - screen.w) < 1e-6);
    const left = columns[0], right = columns.at(-1);
    assert.ok(left.y > right.y && left.y + left.h < right.y + right.h);
    assert.ok(Math.abs(screen.x - (tv.x + tv.w * 130 / 741)) < .1);
    assert.ok(Math.abs(screen.y - (tv.y + tv.h * 85 / 494)) < .1);
  }
});
