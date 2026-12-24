import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

/** The content of a page, with the same edges everywhere */
export function Page({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <main className={`flex w-full min-w-0 flex-col gap-6 px-5 pt-[max(20px,env(safe-area-inset-top))] md:gap-7 md:px-[clamp(16px,2.5vw,32px)] ${className}`}>{children}</main>;
}

export const PageTitle = ({ children }: { children: ReactNode }) => (
  <h1 className="text-[32px] leading-[1.1] tracking-[-0.02em] md:text-4xl">{children}</h1>
);

export const SectionTitle = ({ children, id }: { children: ReactNode; id?: string }) => (
  <h2 id={id} className="text-[21px] leading-tight tracking-[-0.01em] md:text-[23px]">{children}</h2>
);

/** In place of a list that is empty, or that could not be loaded */
export function Empty({ icon, title, text, children }: { icon: IconName; title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-[20px] bg-raised px-6 py-14 text-center">
      <span className="text-accent"><Icon name={icon} size={36} /></span>
      <h2 className="text-[23px]">{title}</h2>
      {text && <p className="max-w-[46ch] text-muted">{text}</p>}
      {children}
    </div>
  );
}

export function Loading() {
  return (
    <div role="status" aria-label="Loading" className="grid grid-cols-1 gap-x-[18px] gap-y-6 sm:grid-cols-[repeat(auto-fill,minmax(220px,1fr))]">
      {Array.from({ length: 4 }, (_, i) => <div key={i} className="aspect-video rounded-[14px] bg-raised motion-safe:animate-pulse" />)}
    </div>
  );
}

export function Bar({ percent, label }: { percent: number; label: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded bg-line">
      <div className="h-full bg-accent transition-[width] duration-500" style={{ width: `${percent}%` }} />
    </div>
  );
}
