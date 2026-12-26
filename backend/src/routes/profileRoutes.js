import { readParentalPin } from '../auth/httpAuth.js';
import { errors } from '../docs/apiDocs.js';
import { ok, okMessage } from '../docs/catalogSchemas.js';
import { MAX_PROFILES, PROFILE_TYPES } from '../models/AppUser.js';
import { requestBaseUrl } from '../services/uploadedImage.js';
import { avatarField } from './userAuthRoutes.js';

const TAG = ['Profiles'];
const security = [{ userToken: [] }];
const nullableStr = { type: ['string', 'null'] };
const PIN_ERRORS = '`403 PARENTAL_PIN_REQUIRED` without the `X-Parental-Pin` header, `403 PARENTAL_PIN_INVALID` when it is wrong, `429 PARENTAL_PIN_LOCKED` (`details.retryAfterSeconds`) after 5 wrong tries.';
const ADULT_NOTE = `\n\nA Kids or Teen profile cannot create or change an Adult profile, or make one Adult: \`403 ADULT_PROFILE_FORBIDDEN\`. With the **Kids Profile Lock** on, the parental PIN allows it: ${PIN_ERRORS}`;

const profile = {
  type: 'object',
  properties: {
    id: { type: 'string', description: "The main profile's id is the account id" },
    name: { type: 'string', examples: ['Aarav'] },
    avatar: { ...nullableStr, description: 'Avatar id (GET /api/app/avatars)' },
    avatarUrl: nullableStr,
    type: { type: 'string', enum: PROFILE_TYPES },
    maxRating: { type: 'string', description: 'Highest age rating this profile gets: Kids U/A 7+, Teen U/A 16+, Adult A (18+)', examples: ['U/A 7+'] },
    isMain: { type: 'boolean', description: 'The profile made at sign up. It cannot be deleted.' },
    isActive: { type: 'boolean', description: 'This device is watching with it' },
    pinRequired: { type: 'boolean', description: 'Ask for the parental PIN before selecting it: an Adult profile, from a Kids or Teen one, with the Kids Profile Lock on' },
  },
};
const idParam = { type: 'object', required: ['id'], properties: { id: { type: 'string', maxLength: 60, description: 'Profile id' } } };
const fields = {
  name: { type: 'string', maxLength: 120, examples: ['Aarav'] },
  type: { type: 'string', maxLength: 20, description: `${PROFILE_TYPES.join(' | ')} (any letter case)`, examples: ['Kids'] },
  avatar: avatarField,
};

/**
 * "Who's watching?": the profiles of the signed-in account. Profiles work with either store; their
 * lists and history need MongoDB.
 */
export function createProfileRoutes({ profileService, libraryService, guards, requireDatabase, publicBaseUrl }) {
  return async function profileRoutes(fastify) {
    fastify.addHook('preHandler', guards.requireUser);
    const options = request => ({ pin: readParentalPin(request), baseUrl: requestBaseUrl(request, publicBaseUrl) });

    fastify.get(
      '/profiles',
      {
        schema: {
          tags: TAG,
          summary: "Who's watching (profiles)",
          description:
            'Every profile of the account, the main one first. Show it after each sign-in. `activeProfileId` is the profile this device is watching with; `null` means it was deleted, so ask again. `profileSelected: false` means none was selected since the sign-in (the main profile is used until then).',
          security,
          response: {
            200: ok({
              type: 'object',
              properties: {
                activeProfileId: nullableStr,
                profileSelected: { type: 'boolean' },
                maxProfiles: { type: 'integer', examples: [MAX_PROFILES] },
                pinConfigured: { type: 'boolean', description: 'The account has a parental PIN. false: offer "Set PIN for Kids & Teens" (PUT /api/app/preferences/parental)' },
                kidsProfileLock: { type: 'boolean', description: 'The Kids Profile Lock works: Parental Controls and the lock are on, and there is a PIN' },
                items: { type: 'array', items: profile },
              },
            }),
            ...errors(401),
          },
        },
      },
      async request => ({ success: true, data: await profileService.list(request.auth) })
    );

    fastify.post(
      '/profiles',
      {
        schema: {
          tags: TAG,
          summary: 'Add a profile',
          description: `Up to ${MAX_PROFILES} profiles, the main one included (\`400 PROFILE_LIMIT_REACHED\`). \`avatar\` is optional.${ADULT_NOTE}`,
          security,
          body: { type: 'object', required: ['name', 'type'], properties: fields },
          response: { 201: ok(profile), ...errors(400, 401, 403, 429) },
        },
      },
      async (request, reply) =>
        reply.status(201).send({
          success: true,
          message: 'The profile has been added.',
          data: await profileService.create(request.auth, request.body, options(request)),
        })
    );

    fastify.put(
      '/profiles/:id',
      {
        schema: {
          tags: TAG,
          summary: 'Edit a profile',
          description: `Name, type or avatar of any profile, the main one included. Send only what changed.${ADULT_NOTE}`,
          security,
          params: idParam,
          body: { type: 'object', properties: fields },
          response: { 200: ok(profile), ...errors(400, 401, 403, 404, 429) },
        },
      },
      async request => ({
        success: true,
        message: 'The profile has been saved.',
        data: await profileService.update(request.auth, request.params.id, request.body, options(request)),
      })
    );

    fastify.delete(
      '/profiles/:id',
      {
        schema: {
          tags: TAG,
          summary: 'Delete a profile',
          description: `Deletes the profile with its My List and history. Not the main one (\`400 MAIN_PROFILE_REQUIRED\`). A device still using it gets \`403 PROFILE_REQUIRED\` until it selects another.`,
          security,
          params: idParam,
          response: { 200: okMessage, ...errors(400, 401, 403, 404) },
        },
      },
      async request => {
        await profileService.remove(request.auth, request.params.id);
        if (requireDatabase.isAvailable()) await libraryService.deleteProfileData([request.params.id]);
        return { success: true, message: 'The profile has been deleted.' };
      }
    );

    fastify.post(
      '/profiles/:id/select',
      {
        schema: {
          tags: TAG,
          summary: 'Select a profile',
          description: `A tap on "Who's watching?". From now on this device (this session, also after Refresh Token) gets the catalog, search, banners, notifications, My List and history of the profile. Reload the app's screens after it.\n\nWith the **Kids Profile Lock** on, going from a Kids or Teen profile to an Adult one (\`pinRequired: true\` in the list) needs the parental PIN: ${PIN_ERRORS} Nothing else asks for it.`,
          security,
          params: idParam,
          response: { 200: ok(profile), ...errors(401, 403, 404, 429) },
        },
      },
      async request => ({ success: true, data: await profileService.select(request.auth, request.params.id, { pin: readParentalPin(request) }) })
    );
  };
}
