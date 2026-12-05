const bytes = { video: 2 * 1024 ** 3, image: 20 * 1024 ** 2, captions: 2 * 1024 ** 2 };
export const mediaRules = {
  video: { extensions: /\.(mp4|webm|m4v)$/i, mime: /^video\/(mp4|webm|x-m4v)$/i, accept: '.mp4,.webm,.m4v', hint: 'MP4 or WebM · up to 2 GB', limit: bytes.video },
  image: { extensions: /\.(jpe?g|png|webp|avif)$/i, mime: /^image\/(jpeg|png|webp|avif)$/i, accept: '.jpg,.jpeg,.png,.webp,.avif', hint: 'JPG, PNG, WebP or AVIF · up to 20 MB', limit: bytes.image },
  captions: { extensions: /\.vtt$/i, mime: /^text\/vtt$/i, accept: '.vtt,text/vtt', hint: 'WebVTT · up to 2 MB', limit: bytes.captions },
};

export function checkFile(file, category) {
  const rule = mediaRules[category];
  if (!file.size) return 'Choose a file that contains data.';
  if (!rule.extensions.test(file.name) || (file.type && file.type !== 'application/octet-stream' && !rule.mime.test(file.type))) {
    return `Unsupported file. Use ${rule.hint.split(' · ')[0]}.`;
  }
  if (file.size > rule.limit) return `This file exceeds the limit of ${rule.hint.split('up to ')[1]}.`;
  return '';
}

export function externalUrl(value, secure = false) {
  try {
    const url = new URL(value.trim());
    const localhost = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (!url.username && !url.password && (url.protocol === 'https:' || (!secure && url.protocol === 'http:' && localhost))) return value.trim();
  } catch {
    // URL parser rejects partial URLs and malformed hosts.
  }
  return '';
}

export function isHls(url = '', format) {
  return format === 'hls' || (format !== 'file' && /\.m3u8(?:[?#]|$)/i.test(url));
}
