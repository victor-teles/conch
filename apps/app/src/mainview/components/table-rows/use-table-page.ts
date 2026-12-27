import { useCallback, useEffect, useRef, useState } from "react";

import type { TablePage, TableTarget } from "@/lib/ipc";

import { getErrorMessage } from "@/lib/error-message";
import { openTable } from "@/lib/ipc";

export interface PageRequest {
  filter: string;
  offset: number;
}

export interface TablePageState {
  status: "loading" | "ready" | "error";
  request: PageRequest;
  page: TablePage | null;
  error: string | null;
}

export const FIRST_PAGE: PageRequest = { filter: "", offset: 0 };

// Keeps the last page on screen while the next one loads. `onPage` runs when
// new rows arrive, before they show.
export const useTablePage = (
  { connectionId, schema, table }: TableTarget,
  onPage: (page: TablePage) => void
) => {
  const [state, setState] = useState<TablePageState>({
    error: null,
    page: null,
    request: FIRST_PAGE,
    status: "loading",
  });
  const latest = useRef(0);

  const load = useCallback(
    async (request: PageRequest) => {
      latest.current += 1;
      const ticket = latest.current;
      setState((current) => ({ ...current, request, status: "loading" }));
      try {
        const page = await openTable({
          connectionId,
          schema,
          table,
          ...request,
        });
        if (ticket === latest.current) {
          onPage(page);
          setState({ error: null, page, request, status: "ready" });
        }
      } catch (error) {
        if (ticket === latest.current) {
          setState({
            error: getErrorMessage(error, "The rows could not be loaded."),
            page: null,
            request,
            status: "error",
          });
        }
      }
    },
    [connectionId, onPage, schema, table]
  );

  useEffect(() => {
    load(FIRST_PAGE);
    return () => {
      latest.current += 1;
    };
  }, [load]);

  const allowEditing = useCallback(
    () =>
      setState((current) =>
        current.page
          ? {
              ...current,
              page: { ...current.page, editing: { state: "ready" } },
            }
          : current
      ),
    []
  );

  return { allowEditing, load, state };
};
