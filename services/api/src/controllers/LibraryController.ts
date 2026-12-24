import { z } from 'zod';
import { RequestError } from '../services/errors';
import type { LibraryService } from '../services/LibraryService';

const MAX_COVER = 10 * 1024 * 1024;

export const Id = z.string().regex(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
const Ids = z.object({ ids: z.array(Id).min(1).max(1000) });

const Change = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000),
  filmed_at: z.string(),
  cover: z.string().regex(/^\d{2}$/).nullable(),
}).partial().strict();

/** Checks what a visitor sends, and passes it on */
export class LibraryController {
  constructor(private readonly library: LibraryService) {}

  list = () => this.library.list();
  trash = () => this.library.trash();
  storageUse = () => this.library.storageUse();

  edit = (id: string, body: unknown) => this.library.edit(parseId(id), parse(Change, body));

  setCover(id: string, picture: Uint8Array) {
    if (picture.length > MAX_COVER) throw new RequestError(413, 'The picture is larger than 10 MB');
    return this.library.setOwnCover(parseId(id), picture);
  }

  moveToTrash = (body: unknown) => this.library.moveToTrash(parse(Ids, body).ids);
  restore = (body: unknown) => this.library.restore(parse(Ids, body).ids);
  deleteOriginals = (body: unknown) => this.library.deleteOriginals(parse(Ids, body).ids);
  original = (id: string) => this.library.original(parseId(id));
  copy = (id: string) => this.library.copy(parseId(id));
  purge = (body: unknown) => this.library.purge(parse(Ids, body).ids);
}

export function parse<T extends z.ZodTypeAny>(schema: T, body: unknown): z.output<T> {
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  const { path, message } = result.error.issues[0]!;
  throw new RequestError(400, [path.join('.'), message].filter(Boolean).join(': '));
}

/** An id that cannot exist is as unknown as any other */
export function parseId(id: string) {
  if (!Id.safeParse(id).success) throw new RequestError(404, 'Not found');
  return id;
}
