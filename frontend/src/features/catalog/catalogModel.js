export const types = ['Film', 'Series', 'Documentary', 'Short'];
export const languages = ['Hindi', 'Bengali', 'Marathi', 'Tamil', 'Telugu', 'Malayalam', 'Kannada', 'Gujarati', 'Punjabi', 'English', 'Other'];
export const statuses = ['Draft', 'Scheduled', 'Published'];
export const accessTiers = ['Subscription', 'Free'];
export const ageRatings = ['U', 'U/A 7+', 'U/A 13+', 'U/A 16+', 'A'];

export function initialContent(title = {}) {
  return {
    name: '', type: 'Film', genre: '', language: 'Hindi', synopsis: '', originalTitle: '', releaseDate: '', rating: '',
    runtime: '', cast: '', director: '', producer: '', tags: '', categoryId: '', status: 'Draft', publishAt: '',
    access: 'Subscription', territories: '', featured: false, priority: null,
    ...title,
    assets: { ...title.assets },
    episodes: (title.episodes || []).map(episode => ({ ...episode })),
    subtitles: (title.subtitles || []).map(track => ({ ...track })),
  };
}

export function releaseIssues(content, status, now = Date.now()) {
  const issues = {};
  if (!content.name.trim()) issues.Details = 'Enter a display title.';
  else if (!content.genre.trim() || !content.synopsis.trim() || !content.releaseDate || !content.rating) {
    issues.Details = 'Fill in genre, synopsis, release date, and age rating.';
  } else if (content.type !== 'Series' && !positiveInteger(content.runtime)) {
    issues.Details = 'Enter a positive whole-number runtime in Details.';
  }

  if (content.type === 'Series') {
    const coordinates = content.episodes.map(episode => Number(episode.season) + ':' + Number(episode.number));
    if (!coordinates.length || content.episodes.some(episode => !episode.name?.trim() || !episode.video ||
      !positiveInteger(episode.season) || !positiveInteger(episode.number) || !positiveInteger(episode.runtime))) {
      issues['Video & audio'] = 'Add at least one episode. Each episode needs its season, number, title, runtime, and video.';
    } else if (new Set(coordinates).size !== coordinates.length) {
      issues['Video & audio'] = 'Each season and episode number combination must be unique.';
    }
  } else if (!content.assets.main) {
    issues['Video & audio'] = 'Attach the main video.';
  }
  if (!issues['Video & audio'] && content.subtitles.some(track => !track.file)) {
    issues['Video & audio'] = 'Attach a WebVTT file to each subtitle row, or remove the empty row.';
  }
  if (!content.assets.poster || !content.assets.thumbnail) {
    issues.Artwork = 'Add a poster and thumbnail.';
  }
  if (status === 'Scheduled' && (!content.publishAt || !(new Date(content.publishAt).getTime() > now))) {
    issues.Distribution = 'Choose a scheduling date and time in the future.';
  }
  return issues;
}

export const maxPriority = 9999;

/** App priority: 1 is shown first in the app; null = no priority. `undefined` when invalid. */
export function priorityValue(value) {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const number = Number(value);
  return Number.isInteger(number) && number >= 1 && number <= maxPriority ? number : undefined;
}

/** Priority order for lists: prioritized titles (1 first), then the rest in their current order. */
export function byPriority(first, second) {
  const [a, b] = [priorityValue(first.priority), priorityValue(second.priority)];
  if (a && b) return a - b;
  return a ? -1 : b ? 1 : 0;
}

export function validateContent(content, status, now = Date.now()) {
  if (priorityValue(content.priority) === undefined) return ['Distribution', `Enter an app priority from 1 to ${maxPriority}, or leave it empty.`];
  if (status === 'Draft') return content.name.trim() ? null : ['Details', 'Enter a display title.'];
  return Object.entries(releaseIssues(content, status, now))[0] || null;
}

function positiveInteger(value) {
  return Number.isInteger(Number(value)) && Number(value) > 0;
}
