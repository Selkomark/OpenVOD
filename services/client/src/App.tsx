import { useCallback, useRef, useState } from 'react';
import { Link, Outlet, ScrollRestoration, useLocation, useNavigate, useOutletContext } from 'react-router';
import { fetchAllVideos, type VideoData } from './api';
import { useUpload } from './upload/useUpload';
import { Plus } from 'lucide-react';

/** What stays while the visitor moves between pages: the running upload, and the list, so that going back shows it at once */
interface Shared {
  videos: VideoData[];
  refreshVideos: () => void;
  upload: ReturnType<typeof useUpload>;
}

export const useShared = () => useOutletContext<Shared>();

function App() {
  const navigate = useNavigate();
  const location = useLocation();
  const onUploadPage = location.pathname === '/upload';
  const isOnUploadPage = useRef(onUploadPage);
  isOnUploadPage.current = onUploadPage;

  const [videos, setVideos] = useState<VideoData[]>([]);
  const refreshVideos = useCallback(() => {
    fetchAllVideos().then(setVideos).catch(console.error);
  }, []);

  // An upload that ended while the visitor was on another page
  const [uploadedId, setUploadedId] = useState<string | null>(null);
  const upload = useUpload((id) => {
    if (isOnUploadPage.current) navigate(`/video/${id}`, { replace: true });
    else setUploadedId(id);
  });

  const { state, error } = upload;
  const news = state
    ? { to: '/upload', text: { sending: `Uploading ${Math.floor((state.sent / state.size) * 100)}%`, waiting: 'Upload waits for the network', 'needs-file': 'Upload paused' }[state.phase] }
    : error ? { to: '/upload', text: 'Upload failed' }
    : uploadedId ? { to: `/video/${uploadedId}`, text: 'Uploaded' }
    : null;

  return (
    <div className="min-h-screen bg-background flex flex-col items-center pb-20">
      <ScrollRestoration />

      <nav className="w-full bg-surface border-b border-white/10 shadow-sm sticky top-0 z-40">
        <div className="w-full max-w-[1400px] mx-auto px-6 sm:px-10 py-4 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 shrink-0 bg-gradient-to-tr from-primary to-secondary rounded-lg flex items-center justify-center">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m22 8-6 4 6 4V8Z" /><rect width="14" height="12" x="2" y="6" rx="2" ry="2" /></svg>
            </div>
            <span className="text-xl font-bold tracking-tight text-white drop-shadow-sm truncate">
              Selkomark - OpenVOD
            </span>
          </Link>

          {news && !onUploadPage ? (
            <Link
              to={news.to}
              state={{ inApp: true }}
              preventScrollReset={location.pathname === '/' && news.to === '/upload'}
              onClick={() => setUploadedId(null)}
              className="shrink-0 whitespace-nowrap bg-white/10 hover:bg-white/20 text-white text-sm px-4 py-2 rounded-full font-medium transition-all"
            >
              {news.text}
            </Link>
          ) : (
            <Link
              to="/upload"
              state={{ inApp: true }}
              preventScrollReset={location.pathname === '/'}
              replace={onUploadPage}
              aria-label="Upload a video"
              className="flex items-center gap-2 bg-white/10 hover:bg-white/20 text-white px-4 py-2 rounded-full font-medium transition-all"
            >
              <Plus className="w-5 h-5" />
              <span className="hidden sm:inline">Create</span>
            </Link>
          )}
        </div>
      </nav>

      <main className="w-full flex-grow flex flex-col items-center">
        <Outlet context={{ videos, refreshVideos, upload } satisfies Shared} />
      </main>
    </div>
  );
}

export default App;
