import { z } from 'zod';
import type { SecondDiskService } from '../services/SecondDiskService';
import { QUALITIES, type SettingsService } from '../services/SettingsService';
import { parse } from './LibraryController';

const Settings = z.object({ highest_quality: z.number().refine(q => QUALITIES.some(known => known === q), 'Unknown quality').nullable() }).strict();

export class SettingsController {
  constructor(private readonly settings: SettingsService, private readonly secondDisk: SecondDiskService) {}

  show = () => this.settings.show();
  change = (body: unknown) => this.settings.setHighestQuality(parse(Settings, body).highest_quality as typeof QUALITIES[number] | null);

  secondDiskNow = () => this.secondDisk.show();
  useSecondDisk = () => this.secondDisk.use();
  copy() {
    void this.secondDisk.copySoon();
    return this.secondDisk.show();
  }
}
