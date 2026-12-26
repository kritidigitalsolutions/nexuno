import mongoose from 'mongoose';

/**
 * Single records of the app, one per key: `company` (company profile), `settings` (default app
 * preferences) and `setup` (start-up work that was done once).
 */
const appConfigSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, trim: true },
    value: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { collection: 'app_config', timestamps: true, minimize: false }
);

export const AppConfig = mongoose.models.AppConfig || mongoose.model('AppConfig', appConfigSchema);

export async function readConfig(key) {
  return (await AppConfig.findOne({ key }).lean())?.value ?? null;
}

/** Start-up work that must happen only once per database, such as adding the default records. */
export async function runOnce(step, work) {
  if ((await readConfig('setup'))?.[step]) return null;
  const result = await work();
  await saveConfig('setup', { [step]: new Date() });
  return result;
}

/** Merges `patch` into the record and returns the saved value. */
export async function saveConfig(key, patch) {
  const set = Object.fromEntries(Object.entries(patch).map(([field, value]) => [`value.${field}`, value]));
  return (await AppConfig.findOneAndUpdate({ key }, { $set: set }, { upsert: true, new: true }).lean()).value;
}
