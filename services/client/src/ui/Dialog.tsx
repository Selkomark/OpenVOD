import { useEffect, useRef, type ReactNode } from 'react';

interface Props {
  label: string;
  onClose: () => void;
  children: ReactNode;
}

/** Open as long as it is rendered. The browser keeps the focus inside and gives it back afterwards. */
export function Dialog({ label, onClose, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    if (!element.open) element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="box"
      aria-label={label}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      // Only the area around the dialog is the dialog element itself
      onMouseDown={(e) => {
        const box = dialog.current!.getBoundingClientRect();
        const outside = e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom;
        if (e.target === dialog.current && outside) onClose();
      }}
    >
      {children}
    </dialog>
  );
}
