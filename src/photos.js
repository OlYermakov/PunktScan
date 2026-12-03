import { MAX_SOURCES, MAX_IMAGE_SIDE } from './core.js?v=__BUILD__';
import { findTable, fullQuad } from './imaging.js?v=__BUILD__';
import { uid, state } from './state.js?v=__BUILD__';
import { $, toast, notice, imageFrom, canvas } from './dom.js?v=__BUILD__';
import { save } from './storage.js?v=__BUILD__';
import { t } from './i18n.js?v=__BUILD__';
import { snapshot, render, setBusy } from './render.js?v=__BUILD__';

// The automatic frame is found at the photo's own size: its thresholds are tuned to real
// photos, and an enlarged small photo (511 × 384) smears the table's edge past them. The frame
// is a fraction of the image either way.
export function frameOf(image, upscale = 1) {
  const w = Math.max(1, Math.round(image.width / Math.max(1, upscale))),
    h = Math.max(1, Math.round(image.height / Math.max(1, upscale))),
    c = canvas(w, h),
    ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, w, h);
  return findTable(ctx.getImageData(0, 0, w, h).data, w, h);
}

export async function addPhotos(files) {
  if (state.busy) return;
  if (state.project.sources.length + files.length > MAX_SOURCES) {
    toast(t('photos.limit', { max: MAX_SOURCES }));
    return;
  }
  snapshot();
  setBusy(true);
  $('progressText').textContent = t('photos.opening');
  notice();
  const failures = [];
  for (const file of files) {
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error(t('photos.tooBig', { name: file.name }));
      if (file.type === 'image/svg+xml') throw new Error(t('photos.svg'));
      const url = URL.createObjectURL(file);
      let im;
      try {
        im = await imageFrom(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      if (im.width * im.height > 60000000)
        throw new Error(t('photos.tooManyPixels', { name: file.name }));
      // A screenshot of a row or two (613 × 48 px) is enlarged to 800 px on its long side, so the
      // frame, grid and text have pixels enough; larger photos are only ever made smaller.
      const side = Math.max(im.width, im.height);
      if (im.width < 40 || im.height < 16)
        throw new Error(t('photos.tooSmall', { name: file.name }));
      const ratio = Math.min(MAX_IMAGE_SIDE / side, Math.max(1, Math.min(4, 800 / side))),
        w = Math.round(im.width * ratio),
        h = Math.round(im.height * ratio);
      const c = canvas(w, h),
        ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(im, 0, 0, w, h);
      await new Promise((r) => setTimeout(r, 0));
      const quad = frameOf(c, ratio) || fullQuad();
      const s = {
        id: uid(),
        name: file.name,
        width: w,
        height: h,
        image: c.toDataURL('image/png'),
        quad,
        order: 'auto',
        enhance: true,
        recognized: false,
        ...(ratio > 1 ? { upscale: ratio } : {}),
      };
      state.project.sources.push(s);
      state.selected = s.id;
    } catch (e) {
      failures.push(e.message);
    }
  }
  setBusy(false);
  state.view = 'frame';
  state.zoom = 1;
  render();
  save();
  if (failures.length) notice(failures.join('\n'));
  $('photoInput').value = '';
}
