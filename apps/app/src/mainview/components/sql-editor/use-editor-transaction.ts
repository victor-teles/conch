import { useEffect, useEffectEvent, useState } from "react";

import type { EditorTransaction } from "@/lib/ipc";

import { getEditorTransaction, onEditorTransactionChanged } from "@/lib/ipc";

// `onEnded` runs when the transaction ended without the user asking for it.
export const useEditorTransaction = (
  connectionId: string,
  onEnded: (reason: string) => void
): EditorTransaction | null => {
  const [transaction, setTransaction] = useState<EditorTransaction | null>(
    null
  );
  const handleEnded = useEffectEvent(onEnded);

  useEffect(() => {
    let isHeard = false;
    const stop = onEditorTransactionChanged(connectionId, (message) => {
      isHeard = true;
      setTransaction(message.transaction);
      if (message.reason) {
        handleEnded(message.reason);
      }
    });
    const load = async () => {
      try {
        const open = await getEditorTransaction(connectionId);
        if (!isHeard) {
          setTransaction(open);
        }
      } catch {
        // the next statement reports the state again
      }
    };
    load();
    return () => {
      isHeard = true;
      stop();
    };
  }, [connectionId]);

  return transaction;
};
