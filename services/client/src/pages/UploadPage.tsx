import { useLocation, useNavigate } from 'react-router';
import { X } from 'lucide-react';
import { useShared } from '../App';
import { UploadDropzone } from '../components/UploadDropzone';

export function UploadPage() {
  const { state: upload, error, start, cancel } = useShared().upload;
  const navigate = useNavigate();
  const inApp = useLocation().state?.inApp;
  const close = () => (inApp ? navigate(-1) : navigate('/', { replace: true, preventScrollReset: true }));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div role="dialog" aria-label="Upload video" className="bg-surface border border-white/10 rounded-2xl shadow-2xl w-full max-w-3xl overflow-hidden relative">
        <div className="flex items-center justify-between p-4 border-b border-white/10 bg-surface/50">
          <h2 className="text-lg font-semibold text-white">Upload video</h2>
          <button onClick={close} aria-label="Close" className="p-2 text-gray-400 hover:text-white rounded-full hover:bg-white/10 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-8 bg-background/50">
          <UploadDropzone upload={upload} onFileSelect={start} onCancel={cancel} />
          {upload && <p className="mt-6 text-sm text-gray-400 text-center">You can close this and look around. The upload goes on.</p>}
          {error && (
            <div role="alert" className="mt-6 p-4 text-red-200 bg-red-900/40 border border-red-500/20 rounded-lg text-center font-mono text-sm shadow-inner">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
