import type { StorageUse } from '../api';
import { formatSize } from '../format';

export function StorageBar({ use: { disk, total } }: { use: StorageUse }) {
  const copies = total.streaming + total.converted + total.pictures;
  const used = total.original + copies;
  // Of the whole disk, but never so small that a part can not be seen
  const width = (bytes: number) => (bytes ? `max(4px, ${(bytes / (disk?.total ?? used)) * 100}%)` : '0');
  return (
    <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-2 md:max-w-[520px]">
      <div className="text-sm font-semibold">{formatSize(used)} used{disk && `, ${formatSize(disk.free)} free on this Mac`}</div>
      <div aria-hidden="true" className="flex h-3 gap-[3px] overflow-hidden rounded-md bg-raised">
        <span className="bg-accent" style={{ width: width(total.original) }} /><span className="bg-streaming" style={{ width: width(copies) }} />
      </div>
      <div className="flex flex-wrap gap-x-[18px] gap-y-1 text-sm text-muted">
        <span className="flex items-center gap-[7px]"><span className="h-[10px] w-[10px] rounded-[3px] bg-accent" />Your original files, {formatSize(total.original)}</span>
        <span className="flex items-center gap-[7px]"><span className="h-[10px] w-[10px] rounded-[3px] bg-streaming" />Copies, {formatSize(copies)}</span>
      </div>
    </div>
  );
}
