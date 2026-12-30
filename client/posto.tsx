// FILE COMUNE A TUTTI I PLUGIN, si modifica SOLO in paseo-gestore-plugin e si copia con ./distribuisci.sh
// Decide se la voce di un plugin sta nella barra laterale come riga, come icona in fondo, o è nascosta.
// La scelta si fa dalla schermata «Gestore plugin» e resta su questo dispositivo, come l'ordine di Paseo.
import type { PluginClientContext, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import * as ui from "@getpaseo/plugin/client/ui";
import { createContext, useContext, type ComponentProps, type ComponentType } from "react";
import { Platform } from "react-native";

export type Posto = "riga" | "icona" | "nascosto";

export interface Voce {
  chiave: string; // unica fra tutti i plugin
  nome: string;
  icona: string; // nome Lucide, per l'elenco del gestore
  predefinito?: Posto;
}

// Ogni plugin ha la sua copia del codice: lo stato comune sta su globalThis.
// Un cambio incompatibile della forma vuole un nome nuovo (_v2), mai una modifica della _v1.
interface Registro {
  scelte: Record<string, Posto>;
  voci: Set<Voce>;
  ascolta: Set<() => void>;
}
const NOME = "__paseoPosti_v1";
const MEMORIA = "paseo-posti-v1";
const POSTI: readonly unknown[] = ["riga", "icona", "nascosto"];

interface Globale {
  [NOME]?: Registro;
  localStorage?: { getItem(chiave: string): string | null; setItem(chiave: string, valore: string): void };
}
const globale = globalThis as unknown as Globale;

function leggiScelte(): Record<string, Posto> {
  if (Platform.OS !== "web") return {};
  try {
    const lette: unknown = JSON.parse(globale.localStorage?.getItem(MEMORIA) ?? "{}");
    return Object.fromEntries(Object.entries(lette as object).filter(([, posto]) => POSTI.includes(posto)));
  } catch {
    return {};
  }
}

function registro(): Registro {
  return (globale[NOME] ??= { scelte: leggiScelte(), voci: new Set(), ascolta: new Set() });
}

function avvisa(): void {
  for (const ascoltatore of [...registro().ascolta]) ascoltatore();
}

export function ascoltaPosti(ascoltatore: () => void): () => void {
  registro().ascolta.add(ascoltatore);
  return () => void registro().ascolta.delete(ascoltatore);
}

export function postoDi(voce: Voce): Posto {
  return registro().scelte[voce.chiave] ?? voce.predefinito ?? "riga";
}

// Con più computer collegati lo stesso plugin si registra più volte: qui compare una volta sola.
export function elencoVoci(): Voce[] {
  return [...new Map([...registro().voci].map((voce) => [voce.chiave, voce])).values()].sort((a, b) =>
    a.nome.localeCompare(b.nome),
  );
}

export function cambiaPosto(chiavi: string[], posto: Posto): void {
  const r = registro();
  for (const chiave of chiavi) r.scelte[chiave] = posto;
  try {
    globale.localStorage?.setItem(MEMORIA, JSON.stringify(r.scelte));
  } catch {
    // Memoria del browser piena o vietata: la scelta vale fino alla chiusura.
  }
  avvisa();
}

const Contesto = createContext<Posto>("riga");
export const usePosto = (): Posto => useContext(Contesto);

type PropsRiga = ComponentProps<typeof ui.SidebarRow> & {
  // Numero da mostrare sull'icona, dove `trailing` non c'è.
  badge?: string;
};
type PropsIcona = Pick<PropsRiga, "icon" | "label" | "active" | "onPress"> & { badge?: { text: string } };

// Al posto di quella di Paseo: si disegna da sola come riga, come icona o per niente.
export function SidebarRow({ badge, ...props }: PropsRiga) {
  const posto = usePosto();
  if (posto === "nascosto") return null;
  if (posto === "riga") return <ui.SidebarRow {...props} />;
  const { SidebarFooterIcon } = ui as unknown as { SidebarFooterIcon: ComponentType<PropsIcona> };
  const { icon, label, active, onPress } = props;
  return (
    <SidebarFooterIcon
      icon={icon}
      onPress={onPress}
      {...(label === undefined ? {} : { label })}
      {...(active === undefined ? {} : { active })}
      {...(badge ? { badge: { text: badge } } : {})}
    />
  );
}

type Contributo = Parameters<PluginClientContext["addSidebarHeaderItem"]>[0];

// Al posto di client.addSidebarHeaderItem o addSidebarFooterItem. Va richiamata la funzione che restituisce.
// `Sottofondo` è lavoro che deve restare acceso anche quando la voce è un'icona o è nascosta.
export function aggiungiVoce(
  client: PluginClientContext,
  zona: "alto" | "fondo",
  voce: Voce,
  contributo: Contributo & { Sottofondo?: ComponentType<PluginSidebarItemProps> },
): () => void {
  const { Sottofondo, Component, ...resto } = contributo;
  const conIcone = client as PluginClientContext & { addSidebarFooterIcon?: PluginClientContext["addSidebarHeaderItem"] };

  const inZona = (Contenuto: ComponentType<PluginSidebarItemProps>) =>
    zona === "alto"
      ? client.addSidebarHeaderItem({ ...resto, Component: Contenuto })
      : client.addSidebarFooterItem({ ...resto, Component: Contenuto });
  const vestita = (posto: Posto, sotto?: ComponentType<PluginSidebarItemProps>) =>
    function VoceConPosto(props: PluginSidebarItemProps) {
      const Sotto = sotto;
      return (
        <Contesto.Provider value={posto}>
          <Component {...props} />
          {Sotto ? <Sotto {...props} /> : null}
        </Contesto.Provider>
      );
    };

  const registra = (posto: Posto): (() => void) => {
    // Le app senza icone in fondo (Finale su iPhone) mostrano la riga.
    const aIcona = posto === "icona" ? conIcone.addSidebarFooterIcon : undefined;
    if (!aIcona) return inZona(vestita(posto === "icona" ? "riga" : posto, Sottofondo));
    const togliIcona = aIcona({ ...resto, Component: vestita("icona") });
    const togliSotto = Sottofondo ? inZona(Sottofondo) : null;
    return () => {
      togliIcona();
      togliSotto?.();
    };
  };

  let attuale: Posto | null = null;
  let togli = (): void => {};
  const applica = (): void => {
    const posto = postoDi(voce);
    if (posto === attuale) return;
    togli();
    attuale = posto;
    togli = registra(posto);
  };

  registro().voci.add(voce);
  applica();
  const smetti = ascoltaPosti(applica);
  avvisa();
  return () => {
    smetti();
    registro().voci.delete(voce);
    togli();
    avvisa();
  };
}
