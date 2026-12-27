import { useCallback, useState } from "react";

export interface EditorMenu {
  isOpen: boolean;
  open: () => void;
  close: () => void;
}

export const useEditorMenu = (focusEditor: () => void): EditorMenu => {
  const [isOpen, setIsOpen] = useState(false);
  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => {
    setIsOpen(false);
    focusEditor();
  }, [focusEditor]);
  return { close, isOpen, open };
};
