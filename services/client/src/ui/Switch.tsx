/** On or off, at once. The area to touch is larger than what is seen. */
export function Switch({ checked, onChange, disabled, labelledBy }: { checked: boolean; onChange: (on: boolean) => void; disabled?: boolean; labelledBy: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-labelledby={labelledBy} disabled={disabled} onClick={() => onChange(!checked)} className="inline-flex h-11 w-[60px] shrink-0 items-center justify-center rounded-xl disabled:opacity-55">
      <span className={`flex h-[30px] w-[52px] items-center rounded-full border-2 px-[3px] transition-colors ${checked ? 'justify-end border-accent bg-accent' : 'justify-start border-muted'}`}>
        <span className={`h-5 w-5 rounded-full ${checked ? 'bg-onaccent' : 'bg-muted'}`} />
      </span>
    </button>
  );
}
