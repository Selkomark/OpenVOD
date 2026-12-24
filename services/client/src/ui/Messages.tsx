import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Dialog } from './Dialog';

interface Note {
  text: string;
  action?: { label: string; run: () => void };
}

interface Question {
  title: string;
  text: string;
  /** What the button says that does it */
  action: string;
}

interface Messages {
  /** A line at the bottom that goes by itself */
  notify: (note: Note) => void;
  /** Resolves to true once the visitor agrees */
  confirm: (question: Question) => Promise<boolean>;
}

const Context = createContext<Messages>(null!);
export const useMessages = () => useContext(Context);

const SHOWN_FOR = 9000;

export function MessagesProvider({ children }: { children: ReactNode }) {
  const [note, setNote] = useState<(Note & { key: number }) | null>(null);
  const [question, setQuestion] = useState<(Question & { answer: (yes: boolean) => void }) | null>(null);
  const [held, setHeld] = useState(false);
  const count = useRef(0);

  const notify = useCallback((next: Note) => setNote({ ...next, key: ++count.current }), []);
  const confirm = useCallback((next: Question) => new Promise<boolean>(answer => setQuestion({ ...next, answer })), []);
  const messages = useMemo(() => ({ notify, confirm }), [notify, confirm]);

  useEffect(() => {
    if (!note || held) return;
    const timer = setTimeout(() => setNote(null), SHOWN_FOR);
    return () => clearTimeout(timer);
  }, [note, held]);

  const answer = (yes: boolean) => { question?.answer(yes); setQuestion(null); };

  return (
    <Context.Provider value={messages}>
      {children}
      <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(88px+var(--saving-line)+env(safe-area-inset-bottom))] z-40 flex justify-center px-4 md:bottom-6">
        {note && (
          <div
            key={note.key}
            onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)}
            onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}
            className="pointer-events-auto flex min-h-[52px] max-w-full items-center gap-2 rounded-2xl bg-ink py-1 pl-4 pr-2 text-[15px] font-medium text-ground shadow-xl"
          >
            <span className="py-2 pr-2">{note.text}</span>
            {note.action && (
              <button type="button" className="min-h-[44px] rounded-xl px-3 font-bold text-[#a3341a] underline-offset-4 hover:underline" onClick={() => { setNote(null); setHeld(false); note.action!.run(); }}>
                {note.action.label}
              </button>
            )}
          </div>
        )}
      </div>
      {question && (
        <Dialog label={question.title} onClose={() => answer(false)}>
          <h2 className="text-[23px] leading-tight">{question.title}</h2>
          <p className="mt-2 text-muted">{question.text}</p>
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <button type="button" className="btn btn-plain" onClick={() => answer(false)}>Cancel</button>
            <button type="button" className="btn btn-accent" onClick={() => answer(true)}>{question.action}</button>
          </div>
        </Dialog>
      )}
    </Context.Provider>
  );
}
