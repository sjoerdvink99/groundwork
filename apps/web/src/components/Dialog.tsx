import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

interface Props {
  label: string;
  className: string;
  onClose: () => void;
  children: ReactNode;
}

function useInertPage() {
  const [returnTo] = useState(() => document.activeElement);

  useEffect(() => {
    const page = document.getElementById("root");
    if (!page) return;
    const wasInert = page.inert;
    page.inert = true;
    return () => {
      page.inert = wasInert;
      if (returnTo instanceof HTMLElement) returnTo.focus();
    };
  }, [returnTo]);
}

const openDialogs: symbol[] = [];

function useUnfocusedKeys(onClose: () => void) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const id = Symbol();
    openDialogs.push(id);
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.target !== document.body || openDialogs.at(-1) !== id) return;
      event.stopPropagation();
      if (event.key === "Escape") onCloseRef.current();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      openDialogs.splice(openDialogs.indexOf(id), 1);
    };
  }, []);
}

export function Dialog({ label, className, onClose, children }: Props) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useInertPage();
  useUnfocusedKeys(onClose);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.contains(document.activeElement)) dialog.focus();
  }, []);

  function handleKeyDown(event: KeyboardEvent) {
    event.stopPropagation();
    if (event.key === "Escape") onClose();
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
      onKeyDown={handleKeyDown}
      onClick={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal
        aria-label={label}
        tabIndex={-1}
        className={`gw-fade-up flex w-full flex-col overflow-hidden rounded-xl border bg-card shadow-2xl outline-none ${className}`}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
