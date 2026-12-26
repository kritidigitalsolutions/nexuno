import { getDatabaseStatus } from '../config/database.js';
import { readConfig, saveConfig } from '../models/AppConfig.js';
import { cleanPreferences, mergePreferences } from './preferencesService.js';

const SETTINGS_KEY = 'settings';
const CACHE_MS = 30 * 1000;

/**
 * Studio Panel → Settings: the app preferences a viewer starts with. A viewer's own choices in
 * My Space always win, so a change here only reaches viewers who have not changed that setting.
 */
export function createAppSettingsService({ isConnected = () => getDatabaseStatus() === 'connected', now = () => Date.now() } = {}) {
  let cached = null;

  async function defaults() {
    // The local file store has no settings record.
    if (!isConnected()) return mergePreferences({});
    if (!cached || now() - cached.at > CACHE_MS) cached = { at: now(), value: mergePreferences(await readConfig(SETTINGS_KEY)) };
    return cached.value;
  }

  return {
    defaults,

    async save(body) {
      const current = await defaults();
      const changes = cleanPreferences(body);
      const next = Object.fromEntries(
        Object.entries(changes).map(([section, value]) => [section, section === 'theme' ? value : { ...current[section], ...value }])
      );
      const value = mergePreferences(await saveConfig(SETTINGS_KEY, next));
      cached = { at: now(), value };
      return value;
    },
  };
}
