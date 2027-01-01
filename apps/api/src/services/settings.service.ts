import {
  DEFAULT_BUSINESS_SETTINGS,
  type BusinessSettings,
  type UpdateSettingsInput,
} from '@routekart/shared';
import { notFound } from '../lib/errors';
import { BusinessModel } from '../models';
import type { BusinessDocument } from '../models/business.model';

/** The shop's settings, with defaults for anything not saved (older shops). */
export async function getSettings(businessId: string): Promise<BusinessSettings> {
  const business = await BusinessModel.findOne({ _id: businessId });
  return settingsOf(business);
}

export function settingsOf(business: BusinessDocument | null): BusinessSettings {
  return { ...DEFAULT_BUSINESS_SETTINGS, ...business?.toObject().settings };
}

/** PATCH /settings (owner only): changes only the fields sent. */
export async function updateSettings(
  businessId: string,
  input: UpdateSettingsInput,
): Promise<BusinessDocument> {
  const $set = Object.fromEntries(
    Object.entries(input).map(([key, value]) => [`settings.${key}`, value]),
  );
  const business = await BusinessModel.findOneAndUpdate(
    { _id: businessId },
    { $set },
    { new: true },
  );
  if (!business) throw notFound('Business');
  return business;
}
