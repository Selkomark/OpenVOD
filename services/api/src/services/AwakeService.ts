import type { SettingsRepository } from '../repositories/SettingsRepository';

/** The helper reports every 20 seconds */
export const HELPER_GONE_AFTER = 90_000;
const NAME = 'keep_awake';

export interface HelperReport {
  on_power: boolean;
  /** Whether the helper keeps the server awake at this moment */
  awake: boolean;
}

/** OpenVOD runs in containers, which can not keep the server awake. A helper on the server follows this setting. */
export class AwakeService {
  private report?: HelperReport & { at: number };

  constructor(private readonly settings: Pick<SettingsRepository, 'get' | 'set'>, private readonly now = Date.now) {}

  async show() {
    const { report } = this;
    const running = report && this.now() - report.at < HELPER_GONE_AFTER;
    return { enabled: await this.enabled(), helper: running ? { on_power: report.on_power, awake: report.awake } : null };
  }

  async set(enabled: boolean) {
    await this.settings.set(NAME, enabled);
    return this.show();
  }

  /** What the helper does now, answered with what it should do */
  async heardFrom({ on_power, awake }: HelperReport) {
    this.report = { on_power, awake, at: this.now() };
    return { enabled: await this.enabled() };
  }

  private enabled = async () => (await this.settings.get(NAME)) === true;
}
