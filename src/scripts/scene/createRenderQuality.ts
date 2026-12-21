// Keep camera and HUD coordinates in CSS pixels even when the GPU renders less.
const levels = [
  {
    maxDpr: 2,
    scale: 1,
    pixelBudget: Infinity,
    reflectionHz: 0,
    windSize: 160,
    mistPixels: 240_000,
    samples: 4,
  },
  {
    maxDpr: 1,
    scale: 1,
    pixelBudget: 1_100_000,
    reflectionHz: 30,
    windSize: 120,
    mistPixels: 180_000,
    samples: 2,
  },
  {
    maxDpr: 1,
    scale: 0.8,
    pixelBudget: 650_000,
    reflectionHz: 20,
    windSize: 88,
    mistPixels: 90_000,
    samples: 0,
  },
];

export function createRenderQuality(coarsePointer: boolean) {
  let best = 0;
  let level = 0;
  let elapsed = 0;
  let frames = 0;
  let fastWindows = 0;
  let slowWindows = 0;

  function measure(delta: number) {
    // Cap isolated stalls without ignoring devices that consistently miss frames.
    if (delta <= 0) return false;
    elapsed += Math.min(delta, 0.25);
    frames++;
    if (elapsed < 2) return false;
    const fps = frames / elapsed;
    elapsed = frames = 0;

    // Two slow windows to step down, six smooth windows to try recovering.
    slowWindows = fps < (level === 0 ? 46 : 35) ? slowWindows + 1 : 0;
    fastWindows = fps > 55 ? fastWindows + 1 : 0;
    if (slowWindows >= 2 && level < levels.length - 1) level++;
    else if (fastWindows >= 6 && level > best) level--;
    else return false;
    fastWindows = slowWindows = 0;
    return true;
  }

  function dimensions(width: number, height: number, dpr: number) {
    const baseline = coarsePointer || Math.min(width, height) <= 600 ? 1 : 0;
    if (baseline !== best) {
      if (level === best) level = baseline;
      best = baseline;
      elapsed = frames = slowWindows = fastWindows = 0;
    }
    const {
      maxDpr,
      scale,
      pixelBudget,
      reflectionHz,
      windSize,
      mistPixels,
      samples,
    } = levels[level];
    const ratio = Math.min(scale, Math.sqrt(pixelBudget / (width * height)));
    const renderWidth = Math.max(1, Math.round(width * ratio));
    const renderHeight = Math.max(1, Math.round(height * ratio));
    const mirrorScale = Math.min(1, 800 / Math.max(renderWidth, renderHeight));
    return {
      renderWidth,
      renderHeight,
      pixelRatio: Math.min(maxDpr, dpr),
      mirrorWidth:
        level === 0 ? 1280 : Math.max(1, Math.round(renderWidth * mirrorScale)),
      mirrorHeight:
        level === 0 ? 800 : Math.max(1, Math.round(renderHeight * mirrorScale)),
      reflectionHz,
      windSize,
      mistPixels,
      samples,
    };
  }

  return { measure, dimensions };
}
