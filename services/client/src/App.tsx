import { useRef, useState } from 'react';
import { Link, NavLink, Outlet, ScrollRestoration, useLocation, useMatch, useNavigate, useOutletContext, useSearchParams } from 'react-router';
import { useLibrary } from './library/useLibrary';
import { isBusy } from './library/status';
import { useUpload } from './upload/useUpload';
import { Icon, Logo, type IconName } from './ui/Icon';
import { PlaylistNameDialog } from './ui/PlaylistDialogs';

/** What stays while the visitor moves between pages: the running upload, and the list, so that going back shows it at once */
interface Shared {
  library: ReturnType<typeof useLibrary>;
  upload: ReturnType<typeof useUpload>;
  /** Asks for a name and opens the new playlist */
  newPlaylist: () => void;
}

export const useShared = () => useOutletContext<Shared>();

const PAGES: { to: string; name: string; icon: IconName }[] = [
  { to: '/', name: 'Home', icon: 'home' },
  { to: '/videos', name: 'Videos', icon: 'videos' },
];

export function App() {
  const navigate = useNavigate();
  const onUploadPage = !!useMatch('/upload');
  const isOnUploadPage = useRef(onUploadPage);
  isOnUploadPage.current = onUploadPage;
  const editing = !!useMatch('/video/:id/edit');

  const library = useLibrary();
  // An upload that ended while the visitor was on another page
  const [uploadedId, setUploadedId] = useState<string | null>(null);
  const upload = useUpload((id) => {
    void library.refresh();
    if (isOnUploadPage.current) navigate(`/video/${id}`, { replace: true });
    else setUploadedId(id);
  });
  const [naming, setNaming] = useState(false);
  const newPlaylist = async (name: string) => {
    const id = await library.createPlaylist(name);
    if (id) navigate(`/playlist/${id}`);
  };
  const shared: Shared = { library, upload, newPlaylist: () => setNaming(true) };

  return (
    <div className="flex min-h-dvh">
      <ScrollRestoration />
      <nav aria-label="Main" className="sticky top-0 hidden h-dvh w-[208px] shrink-0 flex-col gap-5 overflow-y-auto bg-side px-4 py-[22px] md:flex xl:w-[228px]">
        <div className="px-3">
          <Link to="/" className="flex min-h-[44px] w-fit items-center gap-[10px] font-display text-[26px] font-bold tracking-[-0.02em] hover:text-accent"><Logo />vod</Link>
        </div>
        <div className="flex flex-col gap-1">
          {[...PAGES, { to: '/trash', name: 'Trash', icon: 'trash' as const }].map(page => (
            <NavLink key={page.to} to={page.to} end={page.to === '/'} className={({ isActive }) => `flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-[15px] font-semibold hover:text-accent ${isActive ? 'bg-line' : ''}`}>
              <Icon name={page.icon} size={20} />{page.name}
            </NavLink>
          ))}
        </div>
        <div className="flex flex-col">
          <div className="flex items-center justify-between pl-3 text-sm font-semibold text-muted">
            <h2 className="font-sans">Playlists</h2>
            <button type="button" aria-label="New playlist" className="icon-btn" onClick={shared.newPlaylist}><Icon name="plus" size={22} /></button>
          </div>
          {library.playlists.map(playlist => (
            <NavLink key={playlist.id} to={`/playlist/${playlist.id}`} className={({ isActive }) => `flex min-h-[44px] items-center justify-between gap-2 rounded-xl px-3 text-[15px] hover:text-accent ${isActive ? 'bg-line' : ''}`}>
              <span className="truncate">{playlist.name}</span><span className="text-[13px] text-muted">{playlist.video_ids.length}</span>
            </NavLink>
          ))}
        </div>
      </nav>

      <div className="flex min-w-0 flex-1 flex-col pb-[calc(84px+env(safe-area-inset-bottom))] md:pb-10">
        {!editing && <TopBar upload={upload} library={library} uploadedId={uploadedId} onSeen={() => setUploadedId(null)} />}
        <Outlet context={shared} />
      </div>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 flex bg-side px-3 pt-2 pb-[calc(8px+env(safe-area-inset-bottom))] md:hidden">
        {[...PAGES, { to: '/upload', name: 'Uploads', icon: 'upload' as const }].map(page => (
          <NavLink key={page.to} to={page.to} end={page.to === '/'} className={({ isActive }) => `flex min-h-[50px] flex-1 flex-col items-center justify-center gap-[3px] text-[13px] font-semibold ${isActive ? 'text-accent' : 'text-muted'}`}>
            <Icon name={page.icon} size={24} />{page.name}
          </NavLink>
        ))}
      </nav>
      {naming && <PlaylistNameDialog title="New playlist" action="Create" onSave={newPlaylist} onClose={() => setNaming(false)} />}
    </div>
  );
}

/** Search, what is going on, and the upload button. Phones have these on their pages. */
function TopBar({ upload: { state, error }, library, uploadedId, onSeen }: Pick<Shared, 'upload' | 'library'> & { uploadedId: string | null; onSeen: () => void }) {
  const busy = library.videos?.filter(isBusy).length ?? 0;
  const news = state
    ? { to: '/upload', part: state.sent / state.size, text: { sending: `Uploading ${Math.floor((state.sent / state.size) * 100)}%`, waiting: 'Upload waits for the network', 'needs-file': 'Upload paused' }[state.phase] }
    : error ? { to: '/upload', text: 'Upload failed' }
    : uploadedId ? { to: `/video/${uploadedId}`, text: 'Uploaded' }
    : null;

  return (
    <header className="hidden flex-wrap items-center gap-3 px-[clamp(16px,2.5vw,32px)] pt-5 md:flex">
      <SearchField className="h-[46px] flex-[1_1_220px]" />
      {news && <Link to={news.to} onClick={onSeen} className="flex min-h-[44px] items-center gap-[10px] px-2 text-sm font-semibold hover:text-accent">{news.part !== undefined && <Ring part={news.part} />}{news.text}</Link>}
      {busy > 0 && <Link to="/videos" className="flex min-h-[44px] items-center gap-[10px] px-2 text-sm font-semibold hover:text-accent"><Ring />{busy} processing</Link>}
      <Link to="/upload" className="btn btn-accent"><Icon name="upload" />Upload</Link>
    </header>
  );
}

/** Without a part it turns: something is going on, and nobody knows for how long */
function Ring({ part }: { part?: number }) {
  return (
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" strokeWidth="3.5" className={part === undefined ? 'motion-safe:animate-spin motion-safe:[animation-duration:2.4s]' : ''}>
      <circle cx="12" cy="12" r="9" stroke="#43324a" />
      <circle cx="12" cy="12" r="9" stroke="#ff8f75" strokeLinecap="round" pathLength="1" strokeDasharray={`${part ?? 0.7} 1`} transform="rotate(-90 12 12)" />
    </svg>
  );
}

/** Filters the page while typing on pages with a list, and else searches the library on Enter */
export function SearchField({ className = '', placeholder = 'Search titles, playlists or dates', autoFocus }: { className?: string; placeholder?: string; autoFocus?: boolean }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const filters = pathname === '/' || pathname === '/videos';
  const [draft, setDraft] = useState('');
  const text = filters ? params.get('q') ?? '' : draft;

  return (
    <form
      role="search"
      className={`flex min-w-0 items-center gap-[10px] rounded-[14px] bg-raised px-[14px] text-muted focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-accent ${className}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (!filters && draft.trim()) { navigate(`/?q=${encodeURIComponent(draft.trim())}`); setDraft(''); }
      }}
    >
      <Icon name="search" size={20} />
      <input
        type="search" aria-label="Search videos" placeholder={placeholder} value={text} autoFocus={autoFocus} enterKeyHint="search"
        onChange={(e) => {
          const q = e.target.value;
          if (!filters) return setDraft(q);
          setParams(now => { if (q) now.set('q', q); else now.delete('q'); return now; }, { replace: true, preventScrollReset: true });
        }}
        className="h-full min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-muted md:text-[15px] [&::-webkit-search-cancel-button]:hidden"
      />
      {text && <button type="button" aria-label="Clear search" className="-mr-3 inline-flex h-11 w-11 shrink-0 items-center justify-center text-ink" onClick={() => (filters ? setParams(now => { now.delete('q'); return now; }, { replace: true, preventScrollReset: true }) : setDraft(''))}><Icon name="close" /></button>}
    </form>
  );
}
