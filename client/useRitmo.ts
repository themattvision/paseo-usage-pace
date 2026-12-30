import { useRpc } from "@getpaseo/plugin/client";
import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { ritmoConfigGetRpc, ritmoConfigSetRpc, ritmoEnableRpc, ritmoUsageRpc, type RitmoConfig, type RitmoConfigResult, type RitmoUsage } from "../shared/contract";
import { allPins, onlyPin, togglePin, viewOf, type Choice } from "../shared/summary";

// Hook condivisi da riga, menu, pillola e pagina: stessa cache, quindi una sola lettura al minuto per tutti.
const REFRESH_MS = 60_000;
const USAGE_KEY = ["usage-pace", "usage"] as const;
const CONFIG_KEY = ["usage-pace", "config"] as const;
const REFRESH_KEY = ["usage-pace", "refresh"] as const;
const ENABLE_KEY = ["usage-pace", "enable"] as const;
const SAVE_KEY = ["usage-pace", "save"] as const;
const NO_PINS: RitmoConfig = { footer: null, pins: [], solo: false };

// La pillola sopra la chat vive fuori da React: qui sa subito che la scelta o i dati sono cambiati.
const changed = new Set<() => void>();
export function onRitmoChange(listener: () => void): () => void {
  changed.add(listener);
  return () => void changed.delete(listener);
}
const announce = () => {
  for (const listener of [...changed]) listener();
};

export function useRitmoUsage() {
  const fetchUsage = useRpc(ritmoUsageRpc);
  return useQuery({
    queryKey: USAGE_KEY,
    queryFn: () => fetchUsage({}),
    refetchInterval: REFRESH_MS,
    staleTime: REFRESH_MS / 2,
  });
}

/** Un numero letto da poco non si richiede di nuovo: troppe letture vicine fanno scattare i limiti dei fornitori. */
function isOld(usage: RitmoUsage | undefined): boolean {
  const now = Date.now();
  if (!usage) return true;
  return usage.providers.some(({ readAt, retryAt, problem }) => {
    if (retryAt && Date.parse(retryAt) > now) return false;
    return problem === "not_checked" || !readAt || now - Date.parse(readAt) > REFRESH_MS;
  });
}

/**
 * Lettura manuale: chiede ai fornitori un dato nuovo e lo mette nella cache comune, cosi' riga e pagina si
 * aggiornano insieme. `refreshing` e il blocco del doppio tocco valgono fra tutte le istanze.
 */
export function useRitmoRefresh() {
  const fetchUsage = useRpc(ritmoUsageRpc);
  const enableUsage = useRpc(ritmoEnableRpc);
  const queryClient = useQueryClient();
  const store = (data: RitmoUsage) => {
    queryClient.setQueryData(USAGE_KEY, data);
    announce();
  };
  const read = useMutation({
    mutationKey: REFRESH_KEY,
    mutationFn: (providerId?: string) => fetchUsage({ force: true, ...(providerId ? { providerId } : {}) }),
    onSuccess: store,
    // Il computer non risponde: lo dice la lettura normale, con il suo errore.
    onError: () => void queryClient.invalidateQueries({ queryKey: USAGE_KEY }),
  });
  const enable = useMutation({ mutationKey: ENABLE_KEY, mutationFn: () => enableUsage({}), onSuccess: store });
  const busy = () => queryClient.isMutating({ mutationKey: REFRESH_KEY }) > 0;
  const refresh = (providerId?: string) => {
    if (!busy()) read.mutate(providerId);
  };
  return {
    refresh,
    refreshIfOld: () => {
      const usage = queryClient.getQueryData<RitmoUsage>(USAGE_KEY);
      if (usage?.error?.code !== "usage_off" && isOld(usage)) refresh();
    },
    refreshing: useIsMutating({ mutationKey: REFRESH_KEY }) > 0,
    enable: () => enable.mutate(),
    enabling: useIsMutating({ mutationKey: ENABLE_KEY }) > 0,
  };
}

/** I fissati, salvati in un posto solo: li usano riga, tasto destro, pillola e pagina. */
function useRitmoConfig() {
  const getConfig = useRpc(ritmoConfigGetRpc);
  const setConfig = useRpc(ritmoConfigSetRpc);
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: CONFIG_KEY, queryFn: () => getConfig({}), staleTime: Infinity });
  const mutation = useMutation({
    mutationKey: SAVE_KEY,
    // Uno alla volta, nell'ordine dei tocchi: con tocchi veloci vince sempre l'ultimo.
    scope: { id: SAVE_KEY.join() },
    mutationFn: (config: RitmoConfig) => setConfig(config),
    // Si vede subito, senza aspettare il salvataggio; se fallisce torna cio' che e' salvato davvero.
    onMutate: (config) => queryClient.setQueryData<RitmoConfigResult>(CONFIG_KEY, { config, error: null }),
    onSuccess: (result) => {
      // Una risposta con altri tocchi in coda e' gia' vecchia.
      if (queryClient.isMutating({ mutationKey: SAVE_KEY }) <= 1) queryClient.setQueryData(CONFIG_KEY, result);
      announce();
    },
    onError: () => void queryClient.invalidateQueries({ queryKey: CONFIG_KEY }),
  });
  return {
    config: query.data?.config ?? NO_PINS,
    change: (next: (config: RitmoConfig) => RitmoConfig) => mutation.mutate(next(queryClient.getQueryData<RitmoConfigResult>(CONFIG_KEY)?.config ?? NO_PINS)),
    configError: mutation.data?.error?.code ?? (mutation.isError ? ("save_failed" as const) : (query.data?.error?.code ?? null)),
  };
}

/** Dati, fissati e ora corrente insieme: tutto cio' che serve per disegnare. */
export function useRitmo() {
  const query = useRitmoUsage();
  const { config, change, configError } = useRitmoConfig();
  const usage = query.data ?? null;
  const providers = usage?.providers ?? [];
  return {
    usage,
    pending: query.isPending,
    unreachable: query.isError,
    ...viewOf(providers, config),
    toggle: (choice: Choice) => change((saved) => togglePin(providers, saved, choice)),
    only: (choice: Choice) => change((saved) => onlyPin(providers, saved, choice)),
    showAll: () => change(allPins),
    configError,
    now: useNow(),
  };
}

/** Un'ora corrente che si aggiorna da sola, per ricalcolare il ritmo senza nuove letture. */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  const tick = useCallback(() => setNow(Date.now()), []);
  useEffect(() => {
    const timer = setInterval(tick, intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs, tick]);
  return now;
}
