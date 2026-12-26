import { NotFoundError, ValidationError } from '../errors/AppError.js';
import { AD_FORMATS, AD_PLACEMENTS, AD_PLATFORMS, AdUnit } from '../models/AdUnit.js';
import { isObjectId } from './subscriptionService.js';

const UNIT_ID = /^ca-app-pub-\d{10,20}\/\d{6,20}$/;
const toIso = value => (value ? new Date(value).toISOString() : null);

function keyOf(options, label, name) {
  const key = Object.keys(options).find(item => options[item] === label || item === label);
  if (!key) throw new ValidationError(`${name} must be one of: ${Object.values(options).join(', ')}.`);
  return key;
}

const formatForAdmin = unit => ({
  id: String(unit._id),
  name: unit.name,
  platform: AD_PLATFORMS[unit.platform],
  format: AD_FORMATS[unit.format],
  placement: AD_PLACEMENTS[unit.placement],
  unitId: unit.unitId || '',
  state: unit.isActive ? 'Active' : 'Inactive',
  createdAt: toIso(unit.createdAt),
  updatedAt: toIso(unit.updatedAt),
});

/** Google AdMob page: the ad units the app asks for with GET /api/app/ads. */
export function createAdUnitService() {
  function readUnit(body, existing) {
    const patch = {};
    if (body.name !== undefined || !existing) {
      patch.name = String(body.name ?? '').trim();
      if (!patch.name) throw new ValidationError('Enter a name for the ad unit.');
    }
    if (body.platform !== undefined || !existing) patch.platform = keyOf(AD_PLATFORMS, body.platform, 'Platform');
    if (body.format !== undefined || !existing) patch.format = keyOf(AD_FORMATS, body.format, 'Ad format');
    if (body.placement !== undefined) patch.placement = keyOf(AD_PLACEMENTS, body.placement, 'Placement');
    if (body.unitId !== undefined) {
      patch.unitId = String(body.unitId).trim();
      if (patch.unitId && !UNIT_ID.test(patch.unitId)) {
        throw new ValidationError('The ad unit ID looks like ca-app-pub-1234567890123456/1234567890. Copy it from AdMob.', 'INVALID_AD_UNIT_ID');
      }
    }
    if (body.state !== undefined) patch.isActive = body.state === 'Active';
    const merged = { ...existing, ...patch };
    if (merged.isActive && !merged.unitId) throw new ValidationError('Add the ad unit ID before turning this ad on.', 'AD_UNIT_ID_REQUIRED');
    return patch;
  }

  async function find(id) {
    const unit = isObjectId(id) ? await AdUnit.findById(id).lean() : null;
    if (!unit) throw new NotFoundError('This ad unit was not found.', 'AD_UNIT_NOT_FOUND');
    return unit;
  }

  return {
    async list() {
      return (await AdUnit.find().sort({ createdAt: -1 }).lean()).map(formatForAdmin);
    },

    async create(body) {
      return formatForAdmin((await AdUnit.create(readUnit(body, null))).toObject());
    },

    async update(id, body) {
      const existing = await find(id);
      return formatForAdmin(await AdUnit.findByIdAndUpdate(existing._id, { $set: readUnit(body, existing) }, { new: true, runValidators: true }).lean());
    },

    async remove(id) {
      await AdUnit.deleteOne({ _id: (await find(id))._id });
    },

    /** App: the ad units that are on, for one platform or both. */
    async listForApp({ platform } = {}) {
      const units = await AdUnit.find({ isActive: true, ...(platform ? { platform } : {}) }).sort({ createdAt: 1 }).lean();
      return units.map(unit => ({
        id: String(unit._id),
        name: unit.name,
        platform: unit.platform,
        format: unit.format,
        placement: unit.placement,
        unitId: unit.unitId,
      }));
    },
  };
}
