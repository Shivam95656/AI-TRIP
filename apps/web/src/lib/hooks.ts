import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { User, Trip, Destination } from "@tripai/shared";
import { api } from "./api";
export interface AppConfig {
  demo: boolean;
  aiConfigured: boolean;
  weatherConfigured: boolean;
  mapsSearchConfigured: boolean;
  collaborationConfigured: boolean;
}
export const useConfig = () =>
  useQuery({
    queryKey: ["config"],
    queryFn: () => api<AppConfig>("/config"),
    staleTime: 300000,
  });
export const useMe = () =>
  useQuery({
    queryKey: ["me"],
    queryFn: () => api<{ user: User; demo: boolean }>("/auth/me"),
    retry: false,
    staleTime: 60000,
  });
export const useTrips = () =>
  useQuery({
    queryKey: ["trips"],
    queryFn: () => api<Trip[]>("/trips?limit=100"),
  });
export function useSaved() {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["saved"],
    queryFn: () => api<string[]>("/saved"),
    retry: false,
  });
  const mutation = useMutation({
    mutationFn: ({ id, saved }: { id: string; saved: boolean }) =>
      api(`/saved/${id}`, { method: "PUT", body: JSON.stringify({ saved }) }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["saved"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return {
    saved: query.data || [],
    toggle: (id: string) =>
      mutation.mutate({ id, saved: !query.data?.includes(id) }),
    pending: mutation.isPending,
  };
}
export const errorToast = (error: unknown) =>
  toast.error(error instanceof Error ? error.message : "Something went wrong.");

export const useCatalog = () =>
  useQuery({
    queryKey: ["destinations", "catalog"],
    queryFn: () => api<Destination[]>("/destinations"),
    staleTime: 60000,
  });
