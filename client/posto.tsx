// FILE COMUNE A TUTTI I PLUGIN, si modifica SOLO in paseo-gestore-plugin e si copia con ./distribuisci.sh
// La voce di un plugin nella barra laterale. Se Gestore plugin è acceso la voce non si disegna da sola, ma
// racconta al pannello cosa mostrare (nome, numero, livello, scheda) e il pannello la mette nella tessera scelta.
// Senza Gestore plugin, o nell'app nativa del telefono, resta una riga normale di Paseo.
import type { PluginClientContext, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import * as ui from "@getpaseo/plugin/client/ui";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
  type ComponentProps,
  type ComponentType,
  type ReactNode,
} from "react";

export type Misura = "piccola" | "media" | "larga" | "grande";

export interface Voce {
  chiave: string; // unica fra tutti i plugin
  nome: string;
  icona: string; // nome Lucide
  cosa: string; // a cosa serve, in una frase: compare fermandosi sopra col mouse
  scheda?: boolean; // ha un'interfaccia sua, quindi anche la misura grande
}

// Scelte proprie del plugin, aggiunte al menu del tasto destro.
export interface MenuVoce {
  titolo: string;
  voci: { nome: string; icona: string; segno?: boolean; onPress(): void }[];
}

// Quello che una voce mostra in questo momento.
export interface Vivo {
  icon?: unknown;
  label?: string | undefined; // descrizione completa, per chi passa sopra e per i lettori di schermo
  active?: boolean | undefined;
  onPress: ComponentProps<typeof ui.SidebarRow>["onPress"];
  trailing?: ReactNode;
  valore?: string | undefined; // il dato che conta, corto: «81%», «21»
  nota?: string | undefined; // una o due parole che lo spiegano
  livello?: number | undefined; // da 0 a 1, riempie la tessera
  colore?: string | undefined;
  menu?: MenuVoce | undefined;
  scheda?: ReactNode; // interfaccia propria, senza hook dei plugin dentro: si disegna nel pannello
}

// Ogni plugin ha la sua copia del codice: lo stato comune sta su globalThis.
// Un cambio incompatibile della forma vuole un nome nuovo (_v3), mai una modifica della _v2.
interface Registro {
  pannelli: number; // quanti Gestore plugin sono accesi, uno per computer collegato
  voci: Set<Voce>;
  vivi: Map<string, Vivo>;
  misure: Record<string, Misura>;
  disposizione: unknown; // la tiene Gestore plugin, uguale per tutte le sue copie
  inFondo: Set<string>; // voci portate in fondo alla barra, fuori dal pannello
  giro: number;
  ascolta: Set<() => void>;
}
const NOME = "__paseoPannello_v2";
const globale = globalThis as unknown as { [NOME]?: Registro };

export function registro(): Registro {
  return (globale[NOME] ??= {
    pannelli: 0,
    voci: new Set(),
    vivi: new Map(),
    misure: {},
    disposizione: null,
    inFondo: new Set(),
    giro: 0,
    ascolta: new Set(),
  });
}

export function avvisa(): void {
  const r = registro();
  r.giro += 1;
  for (const ascoltatore of [...r.ascolta]) ascoltatore();
}

export function ascolta(ascoltatore: () => void): () => void {
  registro().ascolta.add(ascoltatore);
  return () => void registro().ascolta.delete(ascoltatore);
}

// Con più computer collegati lo stesso plugin si registra più volte: qui compare una volta sola.
export function elencoVoci(): Voce[] {
  return [...new Map([...registro().voci].map((voce) => [voce.chiave, voce])).values()];
}

const Contesto = createContext<string | null>(null);

// La misura della tessera, oppure «riga» se la voce si disegna da sola. Serve a leggere i dati pesanti solo quando
// si vedono, e a chi ha una riga tutta sua per sapere se usarla.
export function useMisura(): Misura | "riga" {
  const chiave = useContext(Contesto);
  const leggi = () => (chiave === null ? "riga" : (registro().misure[chiave] ?? "piccola"));
  return useSyncExternalStore(ascolta, leggi, leggi);
}

type PropsRiga = ComponentProps<typeof ui.SidebarRow> & Pick<Vivo, "valore" | "nota" | "livello" | "colore" | "menu" | "scheda">;

// Al posto di quella di Paseo.
export function SidebarRow({ valore, nota, livello, colore, menu, scheda, ...riga }: PropsRiga) {
  const chiave = useContext(Contesto);
  const mio = useRef<Vivo | null>(null);
  // A ogni disegno del plugin il pannello riceve la versione aggiornata.
  useEffect(() => {
    if (chiave === null) return;
    const { icon, label, active, onPress, trailing } = riga as Vivo;
    const vivo: Vivo = { icon, label, active, onPress, trailing, valore, nota, livello, colore, menu, scheda };
    mio.current = vivo;
    registro().vivi.set(chiave, vivo);
    avvisa();
  });
  useEffect(
    () => () => {
      if (chiave === null || registro().vivi.get(chiave) !== mio.current) return;
      registro().vivi.delete(chiave);
      avvisa();
    },
    [chiave],
  );
  return chiave === null ? <ui.SidebarRow {...riga} /> : null;
}

type Contributo = Parameters<PluginClientContext["addSidebarHeaderItem"]>[0];
type PropsIcona = Pick<ComponentProps<typeof ui.SidebarRow>, "icon" | "label" | "active" | "onPress"> & {
  badge?: { text: string };
};

// Icona in fondo alla barra, disegnata con quello che la voce racconta.
function Icona({ voce }: { voce: Voce }) {
  useSyncExternalStore(ascolta, () => registro().vivi.get(voce.chiave));
  const vivo = registro().vivi.get(voce.chiave);
  const { SidebarFooterIcon } = ui as unknown as { SidebarFooterIcon: ComponentType<PropsIcona> };
  if (!vivo) return null;
  const { icon, label, active, onPress, valore, livello } = vivo as Vivo & PropsIcona;
  return (
    <SidebarFooterIcon
      icon={icon ?? voce.icona}
      onPress={onPress}
      label={label ?? voce.nome}
      active={active ?? false}
      {...(valore && livello === undefined ? { badge: { text: valore } } : {})}
    />
  );
}

// Al posto di client.addSidebarHeaderItem o addSidebarFooterItem. Va richiamata la funzione che restituisce.
// `zona` è dove sta la voce senza pannello. Una voce di zona «fondo» portata in fondo torna la sua riga originale.
export function aggiungiVoce(
  client: PluginClientContext,
  zona: "alto" | "fondo",
  voce: Voce,
  { Component, ...resto }: Contributo,
): () => void {
  const conIcone = client as PluginClientContext & { addSidebarFooterIcon?: PluginClientContext["addSidebarHeaderItem"] };
  const r = registro();

  function VoceDelPannello(props: PluginSidebarItemProps) {
    const daSola = useSyncExternalStore(
      ascolta,
      () => r.pannelli === 0 || (zona === "fondo" && r.inFondo.has(voce.chiave)),
    );
    return (
      <Contesto.Provider value={daSola ? null : voce.chiave}>
        <Component {...props} />
      </Contesto.Provider>
    );
  }

  // Sempre montata: anche ridotta a icona o nascosta, il plugin continua il suo lavoro.
  const togliVoce =
    zona === "alto"
      ? client.addSidebarHeaderItem({ ...resto, Component: VoceDelPannello })
      : client.addSidebarFooterItem({ ...resto, Component: VoceDelPannello });

  let togliIcona: (() => void) | null = null;
  const applica = (): void => {
    const serve = zona === "alto" && r.pannelli > 0 && r.inFondo.has(voce.chiave);
    if (serve && !togliIcona && conIcone.addSidebarFooterIcon) {
      togliIcona = conIcone.addSidebarFooterIcon({ ...resto, Component: () => <Icona voce={voce} /> });
    } else if (!serve && togliIcona) {
      togliIcona();
      togliIcona = null;
    }
  };

  r.voci.add(voce);
  applica();
  const smetti = ascolta(applica);
  avvisa();
  return () => {
    smetti();
    r.voci.delete(voce);
    togliIcona?.();
    togliVoce();
    avvisa();
  };
}
