import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

// Finestra di consumo di un provider (Session, Weekly, 5-hour, ...). Il label arriva dalla fonte dati.
export const UsageWindowSchema = z.object({
  id: z.string(),
  label: z.string(),
  usedPct: z.number().nullable(),
  remainingPct: z.number().nullable(),
  resetsAt: z.string().nullable(),
  durationSec: z.number().positive().nullable(),
});
export type UsageWindow = z.infer<typeof UsageWindowSchema>;

// Saldo o spesa: credito rimasto, speso oggi, richieste. Non e' una finestra a tempo, quindi non ha un ritmo.
export const UsageBalanceSchema = z.object({
  id: z.string(),
  label: z.string(),
  used: z.number().nullable(),
  remaining: z.number().nullable(),
  limit: z.number().nullable(),
  unit: z.enum(["usd", "credits", "requests", "tokens"]),
  resetsAt: z.string().nullable(),
});
export type UsageBalance = z.infer<typeof UsageBalanceSchema>;

// Codice stabile del problema di lettura di un provider. Il testo lo scrive il client,
// nella lingua dell'app: il server non produce testo per l'utente.
export const ProviderProblemSchema = z.enum([
  "rate_limited",
  "expired",
  "rejected",
  "no_quota",
  "unavailable",
  "read_failed",
  // Fonte che si legge solo su richiesta (es. Antigravity) e non ancora letta.
  "not_checked",
]);
export type ProviderProblem = z.infer<typeof ProviderProblemSchema>;

export const ProviderUsageSchema = z.object({
  id: z.string(),
  name: z.string(),
  iconSvg: z.string().nullable(),
  plan: z.string().nullable(),
  problem: ProviderProblemSchema.nullable(),
  // Vero quando le finestre mostrate vengono dall'ultima lettura riuscita.
  showingLastReading: z.boolean(),
  // Quando il fornitore ha dato i numeri mostrati.
  readAt: z.string().nullable(),
  // Prima di quest'ora il fornitore non risponde (limite di richieste).
  retryAt: z.string().nullable(),
  // Si aggiorna solo su richiesta.
  manual: z.boolean(),
  // Email o nome dell'account: la UI lo mostra solo se la stessa fonte ha piu' account.
  account: z.string().nullable(),
  // Strumenti configurati in Paseo che consumano questo stesso limite.
  tools: z.array(z.string()),
  // Gli stessi, con l'id di Paseo: dicono quale limite consuma una chat.
  toolIds: z.array(z.string()).default([]),
  windows: z.array(UsageWindowSchema),
  balances: z.array(UsageBalanceSchema),
});
export type ProviderUsage = z.infer<typeof ProviderUsageSchema>;

// Strumento attivo in Paseo che non ha un limite da mostrare, con il motivo.
export const OtherToolSchema = z.object({
  id: z.string(),
  name: z.string(),
  iconSvg: z.string().nullable(),
  reason: z.enum(["no_limit", "sign_in"]),
});
export type OtherTool = z.infer<typeof OtherToolSchema>;

export const RitmoErrorSchema = z.object({
  code: z.enum([
    // La lettura dei consumi e' spenta nelle impostazioni di Paseo su questo computer.
    "usage_off",
    "not_installed",
    // Il comando c'e' ma il motore di Paseo non risponde.
    "unreachable",
    "timeout",
    "command_failed",
    "bad_output",
  ]),
  // Testo inglese di ripiego per i log tecnici. La UI usa solo il code.
  message: z.string(),
});
export type RitmoError = z.infer<typeof RitmoErrorSchema>;

export const RitmoUsageSchema = z.object({
  providers: z.array(ProviderUsageSchema),
  others: z.array(OtherToolSchema),
  fetchedAt: z.string(),
  stale: z.boolean(),
  error: RitmoErrorSchema.nullable(),
});
export type RitmoUsage = z.infer<typeof RitmoUsageSchema>;

// Configurazione: cosa mostrare nella riga in fondo, nella pillola e in alto nella pagina.
// `pins` sono i fissati, nell'ordine in cui si vedono. Con `solo` si vede soltanto `footer`, gli altri restano
// fissati e tornano. I file scritti prima dei fissati hanno solo `footer`, che vale come unico fissato; null e
// nessun fissato vuol dire default della UI. Un saldo si salva come windowId "balance:<id>".
export const PinSchema = z.object({ providerId: z.string().min(1), windowId: z.string().min(1) });
export type Pin = z.infer<typeof PinSchema>;

export const RitmoConfigSchema = z.object({
  footer: PinSchema.nullable(),
  pins: z.array(PinSchema).max(100).default([]),
  solo: z.boolean().default(false),
});
export type RitmoConfig = z.infer<typeof RitmoConfigSchema>;

export const ConfigErrorCodeSchema = z.enum(["invalid_file", "invalid_input", "write_failed"]);
export type ConfigErrorCode = z.infer<typeof ConfigErrorCodeSchema>;

export const ConfigErrorSchema = z.object({
  code: ConfigErrorCodeSchema,
  // Testo inglese di ripiego per i log tecnici. La UI usa solo il code.
  message: z.string(),
});

export const RitmoConfigResultSchema = z.object({
  config: RitmoConfigSchema,
  error: ConfigErrorSchema.nullable(),
});
export type RitmoConfigResult = z.infer<typeof RitmoConfigResultSchema>;

export const ritmoUsageRpc = defineRpc({
  name: "pace.usage",
  // force: lettura manuale, salta la cache di 30 secondi del plugin e chiede a Paseo di rileggere.
  // providerId: rilegge solo quel fornitore, gli altri restano com'erano.
  input: z.object({ force: z.boolean().optional(), providerId: z.string().optional() }),
  output: RitmoUsageSchema,
});

// Riaccende la lettura dei consumi nelle impostazioni di Paseo, poi rilegge.
export const ritmoEnableRpc = defineRpc({
  name: "pace.enable",
  input: z.object({}),
  output: RitmoUsageSchema,
});

export const ritmoConfigGetRpc = defineRpc({
  name: "pace.config.get",
  input: z.object({}),
  output: RitmoConfigResultSchema,
});

export const ritmoConfigSetRpc = defineRpc({
  name: "pace.config.set",
  input: RitmoConfigSchema,
  output: RitmoConfigResultSchema,
});

// Esito del disegno della pillola sui telefoni, scritto nei log del plugin: l'app nativa non si
// puo' ispezionare dal daemon.
export const paintReportRpc = defineRpc({
  name: "pace.paint.report",
  input: z.object({ report: z.string().max(500) }),
  output: z.object({}),
});
