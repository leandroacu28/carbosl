"use client";

import { useRef, useState } from "react";

interface Editor<T> {
  /** Changes on every opening so the form always starts clean. */
  key: number;
  item: T | null;
}

/**
 * Open state of a create/edit dialog, and the element that gets the focus
 * back when it closes.
 */
export function useEditor<T>() {
  const [editor, setEditor] = useState<Editor<T> | null>(null);
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLElement | null>(null);
  const createButtonRef = useRef<HTMLButtonElement>(null);

  function openEditor(item: T | null, trigger: HTMLElement) {
    triggerRef.current = trigger;
    setEditor((current) => ({ key: (current?.key ?? 0) + 1, item }));
    setOpen(true);
  }

  function restoreFocus() {
    const trigger = triggerRef.current;
    (trigger?.isConnected ? trigger : createButtonRef.current)?.focus();
  }

  return {
    editor,
    open,
    close: () => setOpen(false),
    openEditor,
    restoreFocus,
    createButtonRef,
  };
}
