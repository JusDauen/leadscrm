import { createContext, useContext } from "react";
import { useGetSession, getGetSessionQueryKey } from "@workspace/api-client-react";

export type SessionRole = "admin" | "agent";

export interface AppSession {
  role: SessionRole;
  contactId: number | null;
}

interface SessionCtx {
  session: AppSession | null;
  loading: boolean;
  refetch: () => void;
}

const SessionContext = createContext<SessionCtx>({
  session: null,
  loading: true,
  refetch: () => {},
});

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const { data, isLoading, refetch } = useGetSession({
    query: { queryKey: getGetSessionQueryKey(), retry: false, staleTime: 60_000, refetchOnWindowFocus: false },
  });

  const session: AppSession | null = data
    ? { role: data.role as SessionRole, contactId: data.contactId ?? null }
    : null;

  return (
    <SessionContext.Provider value={{ session, loading: isLoading, refetch }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(): SessionCtx {
  return useContext(SessionContext);
}
