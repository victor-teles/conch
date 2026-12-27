import { useConnections } from "@/components/launcher/connections/connections-provider";

import { SqlEditorView } from "./sql-editor-view";

interface SqlEditorScreenProps {
  connectionId: string;
  sql: string;
  onBack: () => void;
}

export function SqlEditorScreen({
  connectionId,
  sql,
  onBack,
}: SqlEditorScreenProps) {
  const { state } = useConnections();
  const connection = state.connections.find((item) => item.id === connectionId);
  return connection ? (
    <SqlEditorView connection={connection} onBack={onBack} sql={sql} />
  ) : null;
}
