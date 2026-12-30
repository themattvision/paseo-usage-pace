import { Icon } from "@getpaseo/plugin/client/ui";

// Le icone Lucide dell'app hanno il tratto sottile e non si possono ingrossare: qui gli stessi disegni
// Lucide con tratto 2.75, sempre a contorno.
const SHAPES = {
  refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  pin: '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  power: '<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  gauge: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
} as const;
export type Forma = keyof typeof SHAPES;

const svgOf = (name: Forma) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round">${SHAPES[name]}</svg>`;

export function Icona({ name, size, color }: { name: Forma; size: number; color: string }) {
  return <Icon icon={{ svg: svgOf(name) }} size={size} color={color} />;
}

/** Il logo del fornitore, o il tachimetro se non ne ha uno. */
export function Logo({ svg, size, color }: { svg: string | null | undefined; size: number; color: string }) {
  return svg ? <Icon icon={{ svg }} size={size} color={color} /> : <Icona name="gauge" size={size} color={color} />;
}
