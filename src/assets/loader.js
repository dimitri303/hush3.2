export const ASSET_DIR = 'assets/';

export const ASSETS = {
  // v3.1: props are resized WebP (aspect ratio kept, so layout is unchanged).
  // The headphones and remote props are disabled in the scene; their images were removed in 3.1 (restore from git history to re-enable).
  books: 'books.webp',
  sleeves: 'sleeves.webp',
  chair: 'chair.webp',
  clockAsset: 'clock.webp',
  plant: 'plant.webp',
  cubeBase: 'cubeBase.webp',
  hifiRack: 'hifi-rack.webp',
  lamp: 'lamp.webp',
  mug: 'mug.webp',
  recordPlayer: 'record-player.webp',
  speaker: 'speaker.webp',
  guestbook: 'guestbook.webp',
  moon: 'moon.webp',
  airship: 'airship.webp',
  cinema: 'cinema.webp',
  vale: 'vale.webp',
  campaigns: 'campaigns.webp',
  future: 'future.webp',
  cityNight: 'city-night.webp',
  roomBackplate: 'room-backplate.webp',
  table: 'table.webp',
  tv: 'tv.webp'
};

// Higher-resolution exports use the same framing as the standard artwork.
export const HIRES = {
  roomBackplate: 'room-backplate@2x.webp',
  cityNight: 'city-night@2x.webp',
  hifiRack: 'hifi-rack@2x.webp',
  table: 'table@2x.webp',
};
const PATINA_ASSETS = new Set(['lamp', 'hifiRack', 'clockAsset', 'table', 'books', 'mug']);
const useHires = () => {
  try { return Math.max(innerWidth, screen.width || 0) * (devicePixelRatio || 1) >= 2200; } catch { return false; }
};

export const images = {};

export function loadAssets(ui) {
  const hires = useHires();
  const assetEntries = Object.entries(ASSETS).map(([k, f]) => [k, hires && HIRES[k] ? HIRES[k] : f]);
  let loadedAssets = 0;

  assetEntries.forEach(([key, file]) => {
    const img = new Image();
    img.onload = () => {
      loadedAssets += 1;
      ui.loaderTxt.textContent = `LOADING ASSETS… ${loadedAssets}/${assetEntries.length}`;
      if (loadedAssets === assetEntries.length) {
        setTimeout(() => ui.init.classList.add('hide'), 500);
      }
    };
    img.onerror = () => {
      // A missing asset is skipped quietly: every draw call already checks
      // naturalWidth, so the room still renders without it.
      console.error(`[hush loader] failed to load: ${ASSET_DIR}${file}`);
      loadedAssets += 1;
      ui.loaderTxt.textContent = `LOADING ASSETS… ${loadedAssets}/${assetEntries.length}`;
      if (loadedAssets === assetEntries.length) {
        setTimeout(() => ui.init.classList.add('hide'), 500);
      }
    };
    img.decoding = 'async';
    const revision = PATINA_ASSETS.has(key) ? 'patina32' : key === 'cityNight' ? 'district32' : 'nocturne32';
    img.src = ASSET_DIR + file + '?art=' + revision;
    images[key] = img;
  });
}
