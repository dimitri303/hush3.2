// Decides whether a lighting layer needs repainting.
//
// Most pass canvases only change when the lamp, TV, music, theme, time of day,
// layout, quality or a debug slider does, yet they used to be cleared, redrawn
// and re-blurred up to 30 times a second. Each pass now describes its inputs as
// a key and repaints only when that key differs from the last one it painted.
export function createRepaintGate() {
  const painted = new Map();
  return {
    // True (and remembered) when `pass` has not been painted with these inputs.
    needs(pass, ...inputs) {
      const key = inputs.join('|');
      if (painted.get(pass) === key) return false;
      painted.set(pass, key);
      return true;
    },
    // Forget everything, e.g. after the browser discards canvas contents.
    reset() { painted.clear(); },
  };
}

// Micro-motion wobbles light by a fraction of a percent, below one 8-bit step
// once a layer's low alpha is applied. In 2% steps only the rare visible
// flicker counts as a change.
export function lightStep(multiplier) { return Math.round(multiplier * 50); }
