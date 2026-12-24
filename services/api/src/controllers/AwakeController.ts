import { z } from 'zod';
import type { AwakeService } from '../services/AwakeService';
import { parse } from './LibraryController';

const Setting = z.object({ enabled: z.boolean() });
const Report = z.object({ on_power: z.boolean(), awake: z.boolean() });

export class AwakeController {
  constructor(private readonly awake: AwakeService) {}

  show = () => this.awake.show();
  set = (body: unknown) => this.awake.set(parse(Setting, body).enabled);
  report = (body: unknown) => this.awake.heardFrom(parse(Report, body));
}
