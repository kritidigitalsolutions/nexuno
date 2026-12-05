export const types = ['Film', 'Series', 'Documentary', 'Short'];
export const languages = ['Hindi', 'Bengali', 'Marathi', 'Tamil', 'Telugu', 'Malayalam', 'Kannada', 'Gujarati', 'Punjabi', 'English', 'Other'];
export const statuses = ['Draft', 'Scheduled', 'Published'];

export function initialContent(title = {}) {
  return {
    name: '', type: 'Film', genre: '', language: 'Hindi', synopsis: '', originalTitle: '', releaseDate: '', rating: '',
    runtime: '', cast: '', director: '', producer: '', tags: '', categoryId: '', status: 'Draft', publishAt: '',
    access: 'Subscription', territories: '', featured: false,
    ...title,
    assets: { ...title.assets },
    episodes: (title.episodes || []).map(episode => ({ ...episode })),
    subtitles: (title.subtitles || []).map(track => ({ ...track })),
  };
}

export function validateContent(content, status, now = Date.now()) {
  if (!content.name.trim()) return ['Details', 'Enter a display title.'];
  if (status === 'Draft') return null;
  if (!content.genre.trim() || !content.synopsis.trim() || !content.releaseDate || !content.rating) {
    return ['Details', 'Fill in genre, synopsis, release date, and age rating.'];
  }
  if (content.type === 'Series') {
    const coordinates = content.episodes.map(episode => `${Number(episode.season)}:${Number(episode.number)}`);
    if (!coordinates.length || content.episodes.some(episode => !episode.name.trim() || !episode.video ||
      !positiveInteger(episode.season) || !positiveInteger(episode.number) || !positiveInteger(episode.runtime))) {
      return ['Video & audio', 'Add at least one episode. Each episode needs its season, number, title, runtime, and video.'];
    }
    if (new Set(coordinates).size !== coordinates.length) return ['Video & audio', 'Each season and episode number combination must be unique.'];
  } else if (!positiveInteger(content.runtime) || !content.assets.main) {
    return ['Video & audio', 'Set a positive whole-number runtime in Details and attach the main video.'];
  }
  if (content.subtitles.some(track => !track.file)) return ['Video & audio', 'Attach a WebVTT file to each subtitle row, or remove the empty row.'];
  if (!content.assets.poster || !content.assets.banner || !content.assets.thumbnail) {
    return ['Artwork', 'Add a poster, banner, and thumbnail.'];
  }
  if (status === 'Scheduled' && (!content.publishAt || !(new Date(content.publishAt).getTime() > now))) {
    return ['Distribution', 'Choose a scheduling date and time in the future.'];
  }
  return null;
}

function positiveInteger(value) {
  return Number.isInteger(Number(value)) && Number(value) > 0;
}
