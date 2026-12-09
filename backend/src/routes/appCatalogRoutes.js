import { errors } from '../docs/apiDocs.js';
import {
  card,
  cardWith,
  cardWithProgress,
  episode,
  episodeOrNull,
  mediaRef,
  objectId,
  ok,
  okMessage,
  page,
  pagingQuery,
  progress,
} from '../docs/catalogSchemas.js';

const CATALOG = ['App Catalog'];
const LIBRARY = ['My List & History'];
const security = [{ userToken: [] }];
const idParam = {
  type: 'object',
  required: ['id'],
  properties: { id: { type: 'string', maxLength: 200, description: 'Title id or slug' } },
};
const contentIdParam = { type: 'object', required: ['contentId'], properties: { contentId: objectId } };

const category = { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, slug: { type: 'string' }, description: { type: 'string' } } };
const section = {
  type: 'object',
  properties: { id: { type: 'string' }, name: { type: 'string' }, slug: { type: 'string' }, items: { type: 'array', items: card } },
};
const playbackQuery = {
  type: 'object',
  properties: {
    episodeId: { ...objectId, description: 'Series only. Defaults to the first episode.' },
  },
};

/**
 * App catalog (Home, browse, details, search, playback) and the user's library (My List,
 * Continue Watching, Watch History). Every route needs the user's access token.
 */
export function createAppCatalogRoutes({ catalogService, libraryService, guards, requireDatabase }) {
  return async function appCatalogRoutes(fastify) {
    fastify.addHook('preHandler', guards.requireUser);
    fastify.addHook('preHandler', requireDatabase);
    const userId = request => request.auth.user.id;

    fastify.get(
      '/home',
      {
        schema: {
          tags: CATALOG,
          summary: 'Home',
          description:
            'Home screen. Without `category` it is the **For You** tab: hero banners, Continue Watching, Trending Now (top 10) and one row per category. ' +
            'Pass a category slug (e.g. `movies`, `web-series`, `originals`) for that tab.',
          security,
          querystring: { type: 'object', properties: { category: { type: 'string', maxLength: 80, description: 'Category slug' } } },
          response: {
            200: ok({
              type: 'object',
              properties: {
                categories: { type: 'array', items: category },
                selectedCategory: { type: ['string', 'null'] },
                banners: { type: 'array', items: cardWith({ description: { type: 'string' }, trailer: mediaRef }) },
                continueWatching: { type: 'array', items: cardWithProgress },
                trending: { type: 'array', items: card },
                sections: { type: 'array', items: section },
              },
            }),
            ...errors(401, 404),
          },
        },
      },
      async request => ({ success: true, data: await catalogService.home(userId(request), request.query) })
    );

    fastify.get(
      '/categories',
      {
        schema: {
          tags: CATALOG,
          summary: 'Categories',
          description: 'Home tabs (Movies, Web Series, Originals...), in Studio Panel order.',
          security,
          response: { 200: ok({ type: 'array', items: category }), ...errors(401) },
        },
      },
      async () => ({ success: true, data: await catalogService.listCategories() })
    );

    fastify.get(
      '/contents',
      {
        schema: {
          tags: CATALOG,
          summary: 'Browse titles (See All)',
          description: 'Lists for "See All", Movies, Popular Movies, Web Series... Filter by type, category, genre or language.',
          security,
          querystring: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['film', 'series', 'documentary', 'short'] },
              category: { type: 'string', maxLength: 80, description: 'Category slug' },
              genre: { type: 'string', maxLength: 60 },
              language: { type: 'string', maxLength: 40 },
              sort: { type: 'string', enum: ['popular', 'latest', 'title'], default: 'popular' },
              ...pagingQuery,
            },
          },
          response: { 200: ok(page(card)), ...errors(400, 401, 404) },
        },
      },
      async request => ({ success: true, data: await catalogService.list(request.query) })
    );

    fastify.get(
      '/contents/:id',
      {
        schema: {
          tags: CATALOG,
          summary: 'Title details',
          description:
            'Details screen: info, cast, trailer, seasons, subtitle languages, whether it is in My List, where the user stopped (`progress`) and `locked` (needs a plan).',
          security,
          params: idParam,
          response: {
            200: ok(
              cardWith({
                description: { type: 'string' },
                originalTitle: { type: 'string' },
                releaseDate: { type: ['string', 'null'] },
                tags: { type: 'array', items: { type: 'string' } },
                cast: {
                  type: 'array',
                  items: { type: 'object', properties: { name: { type: 'string' }, role: { type: 'string' }, image: { type: 'string' } } },
                },
                director: { type: 'string' },
                producer: { type: 'string' },
                trailer: mediaRef,
                subtitles: { type: 'array', items: { type: 'object', properties: { language: { type: 'string' }, label: { type: 'string' } } } },
                categories: { type: 'array', items: category },
                seasons: {
                  type: 'array',
                  items: { type: 'object', properties: { seasonNumber: { type: 'integer' }, episodeCount: { type: 'integer' } } },
                },
                inWatchlist: { type: 'boolean' },
                progress,
                locked: { type: 'boolean' },
              })
            ),
            ...errors(401, 404),
          },
        },
      },
      async request => ({ success: true, data: await catalogService.detail(userId(request), request.params.id) })
    );

    fastify.get(
      '/contents/:id/episodes',
      {
        schema: {
          tags: CATALOG,
          summary: 'Episodes',
          description: 'Episodes tab. Pass `season` for the Season dropdown.',
          security,
          params: idParam,
          querystring: { type: 'object', properties: { season: { type: 'integer', minimum: 1 } } },
          response: { 200: ok({ type: 'array', items: episode }), ...errors(401, 404) },
        },
      },
      async request => ({ success: true, data: await catalogService.episodes(request.params.id, request.query) })
    );

    fastify.get(
      '/contents/:id/similar',
      {
        schema: {
          tags: CATALOG,
          summary: 'More Like This',
          security,
          params: idParam,
          querystring: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 30, default: 12 } } },
          response: { 200: ok({ type: 'array', items: card }), ...errors(401, 404) },
        },
      },
      async request => ({ success: true, data: await catalogService.similar(request.params.id, request.query) })
    );

    fastify.get(
      '/search',
      {
        schema: {
          tags: CATALOG,
          summary: 'Search',
          description: 'Search by title, actor, genre or tag. An empty `q` returns "Suggested for you".',
          security,
          querystring: { type: 'object', properties: { q: { type: 'string', maxLength: 80 }, ...pagingQuery } },
          response: {
            200: ok({ ...page(card), properties: { ...page(card).properties, query: { type: 'string' } } }),
            ...errors(401),
          },
        },
      },
      async request => ({ success: true, data: await catalogService.search(request.query) })
    );

    const playbackResponse = {
      type: 'object',
      properties: {
        contentId: { type: 'string' },
        title: { type: 'string' },
        episode: episodeOrNull,
        video: mediaRef,
        subtitles: {
          type: 'array',
          items: { type: 'object', properties: { language: { type: 'string' }, label: { type: 'string' }, url: { type: 'string' } } },
        },
        resumeFromSeconds: { type: 'number' },
        nextEpisode: episodeOrNull,
      },
    };

    fastify.get(
      '/contents/:id/play',
      {
        schema: {
          tags: CATALOG,
          summary: 'Play Now',
          description:
            'Returns the stream URL, subtitles, resume position and next episode, and counts a view.\n\n' +
            'Errors: `403 SUBSCRIPTION_REQUIRED` (needs a plan), `403 PARENTAL_PIN_REQUIRED` / `PARENTAL_PIN_INVALID` (send the 4-digit PIN in the `X-Parental-Pin` header), `403 CONTENT_RESTRICTED`.',
          security,
          params: idParam,
          querystring: playbackQuery,
          response: { 200: ok(playbackResponse), ...errors(401, 403, 404, 429) },
        },
      },
      async request => ({
        success: true,
        data: await catalogService.play(userId(request), request.params.id, {
          episodeId: request.query.episodeId,
          pin: request.headers['x-parental-pin'],
        }),
      })
    );

    fastify.get(
      '/contents/:id/download',
      {
        schema: {
          tags: CATALOG,
          summary: 'Download',
          description:
            'File URL for offline viewing. Needs a plan that includes downloads (`403 DOWNLOADS_NOT_INCLUDED`). The downloaded files are kept on the device (My Downloads).',
          security,
          params: idParam,
          querystring: playbackQuery,
          response: {
            200: ok({
              type: 'object',
              properties: {
                contentId: { type: 'string' },
                title: { type: 'string' },
                episode: episodeOrNull,
                video: mediaRef,
                poster: mediaRef,
              },
            }),
            ...errors(401, 403, 404, 429),
          },
        },
      },
      async request => ({
        success: true,
        data: await catalogService.download(userId(request), request.params.id, {
          episodeId: request.query.episodeId,
          pin: request.headers['x-parental-pin'],
        }),
      })
    );

    // My List
    fastify.get(
      '/watchlist',
      {
        schema: {
          tags: LIBRARY,
          summary: 'My Watchlist',
          security,
          response: { 200: ok({ type: 'array', items: cardWith({ addedAt: { type: ['string', 'null'] } }) }), ...errors(401) },
        },
      },
      async request => ({ success: true, data: await libraryService.watchlist(userId(request)) })
    );

    const watchlistState = ok({ type: 'object', properties: { contentId: { type: 'string' }, inWatchlist: { type: 'boolean' } } });
    fastify.post(
      '/watchlist/:contentId',
      {
        schema: {
          tags: LIBRARY,
          summary: 'Add to My List',
          security,
          params: contentIdParam,
          response: { 200: watchlistState, ...errors(401, 404) },
        },
      },
      async request => ({ success: true, data: await libraryService.addToWatchlist(userId(request), request.params.contentId) })
    );

    fastify.delete(
      '/watchlist/:contentId',
      {
        schema: {
          tags: LIBRARY,
          summary: 'Remove from My List',
          security,
          params: contentIdParam,
          response: { 200: watchlistState, ...errors(401) },
        },
      },
      async request => ({
        success: true,
        data: await libraryService.removeFromWatchlist(userId(request), request.params.contentId),
      })
    );

    // Continue Watching & Watch History
    const historyItem = cardWith({
      episode: episodeOrNull,
      positionSeconds: { type: 'number' },
      durationSeconds: { type: 'number' },
      completed: { type: 'boolean' },
      lastWatchedAt: { type: ['string', 'null'] },
    });

    fastify.get(
      '/watch-history',
      {
        schema: {
          tags: LIBRARY,
          summary: 'Watch History',
          description: 'Newest first. The app groups it by day (Yesterday, 2 days ago...).',
          security,
          querystring: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 } } },
          response: { 200: ok({ type: 'array', items: historyItem }), ...errors(401) },
        },
      },
      async request => ({ success: true, data: await libraryService.history(userId(request), request.query) })
    );

    fastify.put(
      '/watch-history/:contentId',
      {
        schema: {
          tags: LIBRARY,
          summary: 'Save playback position',
          description:
            'Call from the player every few seconds and on pause/exit. Feeds Continue Watching and Watch History. For a series send `episodeId`. Past 95% the title is marked completed.',
          security,
          params: contentIdParam,
          body: {
            type: 'object',
            required: ['positionSeconds', 'durationSeconds'],
            properties: {
              episodeId: objectId,
              positionSeconds: { type: 'number', minimum: 0, examples: [1104] },
              durationSeconds: { type: 'number', minimum: 0, examples: [2520] },
            },
          },
          response: {
            200: ok({
              type: 'object',
              properties: {
                contentId: { type: 'string' },
                episodeId: { type: ['string', 'null'] },
                positionSeconds: { type: 'number' },
                durationSeconds: { type: 'number' },
                completed: { type: 'boolean' },
                lastWatchedAt: { type: ['string', 'null'] },
              },
            }),
            ...errors(400, 401, 404),
          },
        },
      },
      async request => ({
        success: true,
        data: await libraryService.saveProgress(userId(request), request.params.contentId, request.body),
      })
    );

    fastify.delete(
      '/watch-history/:contentId',
      {
        schema: {
          tags: LIBRARY,
          summary: 'Remove from Watch History',
          security,
          params: contentIdParam,
          response: { 200: okMessage, ...errors(401) },
        },
      },
      async request => {
        await libraryService.removeFromHistory(userId(request), request.params.contentId);
        return { success: true, message: 'Removed from your watch history.' };
      }
    );

    fastify.delete(
      '/watch-history',
      {
        schema: {
          tags: LIBRARY,
          summary: 'Clear History',
          security,
          response: { 200: ok({ type: 'object', properties: { removed: { type: 'integer' } } }), ...errors(401) },
        },
      },
      async request => ({ success: true, data: await libraryService.clearHistory(userId(request)) })
    );
  };
}
