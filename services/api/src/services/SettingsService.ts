import type { SettingsRepository } from '../repositories/SettingsRepository';

export const QUALITIES = [2160, 1440, 1080, 720, 480] as const;
export type Quality = typeof QUALITIES[number];
const NAME = 'highest_quality';

/** Choices of the visitor for the whole of OpenVOD */
export class SettingsService {
  constructor(private readonly settings: Pick<SettingsRepository, 'get' | 'set'>) {}

  /** `highest_quality` is null when the copies are made as large as the video */
  async show(): Promise<{ highest_quality: Quality | null }> {
    const found = await this.settings.get(NAME);
    return { highest_quality: QUALITIES.find(q => q === found) ?? null };
  }

  async setHighestQuality(quality: Quality | null) {
    await this.settings.set(NAME, quality);
    return this.show();
  }
}
