// core/media.js
// Перенос core/media.js из reference: парсинг медиа-URL и превью.
// Логика не изменена (провайдеры YouTube/Vimeo/Rutube/VK/Dailymotion,
// прямые файлы, картинки, заглушка). Исправлен только баг reference:
// в renderVideo ссылка «Открыть видео» использовала несуществующий
// глобальный Store.esc — теперь локальный escapeHtml из utils.

import { escapeHtml } from './utils.js';

const VIDEO_PROVIDERS = [
  {
    name: 'YouTube',
    re: /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/,
    embed: (m) => `https://youtube.com/embed/${m[1]}?rel=0`
  },
  {
    name: 'Vimeo',
    re: /vimeo\.com\/(?:video\/)?(\d+)/,
    embed: (m) => `https://player.vimeo.com/video/${m[1]}`
  },
  {
    name: 'Rutube',
    re: /rutube\.ru\/(?:video|play\/embed)\/([a-zA-Z0-9]+)/,
    embed: (m) => `https://rutube.ru/play/embed/${m[1]}`
  },
  {
    name: 'VK',
    re: /(?:vk\.com|vkvideo\.ru)\/video(?:_?)(-?\d+)_(\d+)/,
    embed: (m) => `https://vk.com/video_ext.php?oid=${m[1]}&id=${m[2]}&hd=2`
  },
  {
    name: 'Dailymotion',
    re: /dailymotion\.com\/video\/([a-zA-Z0-9]+)/,
    embed: (m) => `https://dailymotion.com/embed/video/${m[1]}`
  }
];

const DIRECT_VIDEO_RE = /\.(mp4|webm|ogg|mov|m4v)(\?|#|$)/i;

export function parseVideoUrl(url) {
  if (!url || typeof url !== 'string') return null;
  url = url.trim();
  if (DIRECT_VIDEO_RE.test(url)) {
    return { type: 'video', directUrl: url, provider: 'Файл' };
  }
  for (const provider of VIDEO_PROVIDERS) {
    const m = url.match(provider.re);
    if (m) return { type: 'iframe', embedUrl: provider.embed(m), provider: provider.name };
  }
  return { type: 'unknown', url };
}

export function renderVideo(url, opts = {}) {
  const maxHeight = opts.maxHeight || 240;
  const marginTop = opts.marginTop !== undefined ? opts.marginTop : 12;
  const borderRadius = opts.borderRadius !== undefined ? opts.borderRadius : 10;
  const info = parseVideoUrl(url);
  if (!info) return null;

  if (info.type === 'iframe') {
    const wrap = document.createElement('div');
    wrap.style.cssText =
      `margin-top:${marginTop}px;border-radius:${borderRadius}px;overflow:hidden;background:#000;position:relative;padding-bottom:56.25%;height:0`;
    const iframe = document.createElement('iframe');
    iframe.src = info.embedUrl;
    iframe.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;border:none';
    iframe.allowFullscreen = true;
    iframe.loading = 'lazy';
    wrap.append(iframe);
    return wrap;
  }

  if (info.type === 'video') {
    const wrap = document.createElement('div');
    wrap.style.cssText =
      `margin-top:${marginTop}px;border-radius:${borderRadius}px;overflow:hidden;background:#000`;
    const video = document.createElement('video');
    video.controls = true;
    video.preload = 'metadata';
    video.style.cssText = `width:100%;max-height:${maxHeight}px;display:block`;
    const source = document.createElement('source');
    source.src = info.directUrl;
    video.append(source);
    wrap.append(video);
    return wrap;
  }

  const linkWrap = document.createElement('div');
  linkWrap.style.cssText = `margin-top:${marginTop}px`;
  linkWrap.innerHTML =
    `<a href="${escapeHtml(info.url)}" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:6px;color:var(--accent-neon);text-decoration:none;font-size:0.85em;padding:8px 12px;background:var(--bg-primary);border-radius:8px;border:1px solid var(--border-subtle)"><i class="ph ph-external-link"></i> Открыть видео</a>`;
  return linkWrap;
}

export function renderImage(url, opts = {}) {
  const maxHeight = opts.maxHeight || 240;
  const marginTop = opts.marginTop !== undefined ? opts.marginTop : 12;
  const borderRadius = opts.borderRadius !== undefined ? opts.borderRadius : 10;
  if (!url || typeof url !== 'string' || !url.trim()) return null;

  const wrap = document.createElement('div');
  wrap.style.cssText =
    `margin-top:${marginTop}px;border-radius:${borderRadius}px;overflow:hidden;background:#000;max-height:${maxHeight}px;position:relative`;
  const img = document.createElement('img');
  img.src = url.trim();
  img.alt = '';
  img.loading = 'lazy';
  img.style.cssText = `width:100%;max-height:${maxHeight}px;object-fit:contain;display:block`;
  img.onerror = () => { wrap.style.display = 'none'; };
  wrap.append(img);
  return wrap;
}

export function renderVideoPlaceholder(opts = {}) {
  const wrap = document.createElement('div');
  wrap.style.cssText =
    'margin-top:12px;padding:16px;text-align:center;background:var(--bg-primary);border-radius:10px;border:1px dashed var(--border-subtle);opacity:0.75;font-size:0.85em';
  wrap.innerHTML =
    '<i class="ph ph-video-camera-slash" style="font-size:1.8em;color:var(--text-muted);display:block;margin-bottom:6px"></i><div style="margin-bottom:8px">Видео не добавлено</div>';
  if (typeof opts.onAdd === 'function') {
    const btn = document.createElement('button');
    btn.className = 'btn btn-secondary';
    btn.style.cssText = 'padding:8px 14px;font-size:0.85em';
    btn.innerHTML = '<i class="ph ph-plus-circle"></i> Добавить видео';
    btn.onclick = opts.onAdd;
    wrap.append(btn);
  }
  return wrap;
}
