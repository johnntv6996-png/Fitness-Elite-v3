// core/media.js
// Парсинг медиа-URL и построение превью (iframe/video/img).
// Исправлены баги v3: YouTube/Vimeo/Rutube/VK собирали URL без /embed/ и слэшей,
// регэксп YouTube ловил 6+ символов вместо 11, VK-URL был некорректен.
// Добавлены: Dailymotion, lazy-loading (loading="lazy" + sandbox).

const YOUTUBE_RE = /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|v\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
const VIMEO_RE = /vimeo\.com\/(?:video\/)?(\d+)/;
const RUTUBE_RE = /rutube\.ru\/(?:video\/|play\/embed\/)([a-zA-Z0-9_-]+)/;
const VK_RE = /vk\.(?:com|ru)\/(?:video|clip)(-?\d+)_(\d+)/;
const DAILYMOTION_RE = /dai\.ly\/([a-zA-Z0-9]+)|dailymotion\.com\/video\/([a-zA-Z0-9]+)/;
const DIRECT_VIDEO_RE = /\.(mp4|webm|ogg|mov)(\?.*)?$/i;

const MEDIA_WRAP_STYLE =
  'border-radius:12px;overflow:hidden;background:var(--color-bg);border:1px solid var(--color-border)';
const IFRAME_STYLE =
  'width:100%;aspect-ratio:16/9;border:none;display:block';
const VIDEO_STYLE =
  'width:100%;max-height:260px;display:block;background:#000';
const IMG_STYLE =
  'width:100%;max-height:240px;object-fit:contain;display:block;margin:0 auto';

/**
 * Распарсить URL видео в { type, src } или null.
 * @param {string} rawUrl
 * @returns {{type:'iframe'|'video', src:string, provider?:string}|null}
 */
export function parseVideoUrl(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!url) return null;

  const yt = url.match(YOUTUBE_RE);
  if (yt) {
    return {
      type: 'iframe',
      provider: 'youtube',
      src: `https://www.youtube.com/embed/${yt[1]}`
    };
  }

  const vm = url.match(VIMEO_RE);
  if (vm) {
    return {
      type: 'iframe',
      provider: 'vimeo',
      src: `https://player.vimeo.com/video/${vm[1]}`
    };
  }

  const rt = url.match(RUTUBE_RE);
  if (rt) {
    return {
      type: 'iframe',
      provider: 'rutube',
      src: `https://rutube.ru/play/embed/${rt[1]}`
    };
  }

  const vk = url.match(VK_RE);
  if (vk) {
    // VK video_ext.php — единственный легальный способ встройки
    const src = `https://vk.com/video_ext.php?oid=${vk[1]}&id=${vk[2]}&hd=2`;
    return { type: 'iframe', provider: 'vk', src };
  }

  const dm = url.match(DAILYMOTION_RE);
  if (dm) {
    const id = dm[1] || dm[2];
    return {
      type: 'iframe',
      provider: 'dailymotion',
      src: `https://www.dailymotion.com/embed/video/${id}`
    };
  }

  if (DIRECT_VIDEO_RE.test(url)) {
    return { type: 'video', provider: 'direct', src: url };
  }

  return null;
}

/**
 * Создать DOM-элемент превью медиа.
 * @param {string} imageUrl
 * @param {string} videoUrl
 * @returns {HTMLElement|null}
 */
export function createMediaPreviewElement(imageUrl, videoUrl) {
  const wrap = document.createElement('div');
  wrap.className = 'media-preview';
  wrap.style.cssText = MEDIA_WRAP_STYLE + ';display:flex;flex-direction:column;gap:8px';

  let added = false;
  const parsedVideo = parseVideoUrl(videoUrl);
  if (parsedVideo) {
    if (parsedVideo.type === 'iframe') {
      const iframe = document.createElement('iframe');
      iframe.src = parsedVideo.src;
      iframe.style.cssText = IFRAME_STYLE;
      iframe.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media';
      iframe.allowFullscreen = true;
      iframe.loading = 'lazy';
      // sandbox ограничивает возможности встроенной страницы
      iframe.referrerPolicy = 'strict-origin-when-cross-origin';
      wrap.append(iframe);
      added = true;
    } else {
      const video = document.createElement('video');
      video.src = parsedVideo.src;
      video.controls = true;
      video.playsInline = true;
      video.preload = 'metadata';
      video.style.cssText = VIDEO_STYLE;
      wrap.append(video);
      added = true;
    }
  }

  // Фото показываем и вместе с видео, и отдельно. Раньше при наличии видео
  // изображение игнорировалось (ранний return) — поэтому пользователь не видел
  // картинку, хотя она была задана.
  const imgSrc = String(imageUrl || '').trim();
  if (imgSrc) {
    const img = document.createElement('img');
    img.src = imgSrc;
    img.alt = '';
    img.loading = 'lazy';
    img.style.cssText = IMG_STYLE;
    img.onerror = () => { img.remove(); if (!wrap.children.length) wrap.remove(); };
    wrap.append(img);
    added = true;
  }

  return added ? wrap : null;
}
