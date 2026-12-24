import { Link } from 'react-router';

export function NotFound({ text = 'This page does not exist.' }: { text?: string }) {
  return (
    <div className="mt-24 px-6 text-center">
      <p className="text-white text-lg">{text}</p>
      <Link to="/" className="inline-block mt-6 bg-white/10 hover:bg-white/20 text-white px-4 py-2 rounded-full font-medium transition-all">Go to the library</Link>
    </div>
  );
}
