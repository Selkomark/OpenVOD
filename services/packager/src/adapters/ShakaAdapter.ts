import { runInTurn } from '../../../worker-kit/src/turn';

export class ShakaAdapter {
  runPackager(args: string[]): Promise<void> {
    console.log('Evaluating packager graph natively: packager-shaka', args.join(' '));
    return runInTurn('packager-shaka', args, { onOutput: text => console.log('[shaka stdout]', text) });
  }
}
