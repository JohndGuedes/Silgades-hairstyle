import { Component, computed, input } from '@angular/core';

/** Círculo como path, para manter todos os ícones num único <path>. */
const c = (cx: number, cy: number, r: number) =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

/** Ícones de traço (24×24), no estilo fino da referência. */
const ICONS = {
  home: 'M3.5 10.5 12 4l8.5 6.5V20a1 1 0 0 1-1 1H15v-6H9v6H4.5a1 1 0 0 1-1-1v-9.5Z',
  calendar: 'M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-12ZM4 10h16M8.5 3v4M15.5 3v4',
  'calendar-check': 'M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-12ZM4 10h16M8.5 3v4M15.5 3v4M9 14.5l2 2 4-4',
  eye: `M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z${c(12, 12, 3)}`,
  'eye-off': 'M3.5 3.5l17 17M10.6 6.1c.5-.1.9-.1 1.4-.1 6 0 9.5 6 9.5 6a17 17 0 0 1-2.8 3.5M6.6 7.4C4 9.2 2.5 12 2.5 12S6 18 12 18c1.7 0 3.2-.5 4.5-1.2M9.9 9.9a3 3 0 0 0 4.2 4.2',
  mail: 'M3.5 6.5A1.5 1.5 0 0 1 5 5h14a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5v-11ZM4 6.5l8 6 8-6',
  user: `${c(12, 8, 4)}M4.5 20.5c.8-3.6 3.8-5.5 7.5-5.5s6.7 1.9 7.5 5.5`,
  users: `${c(9, 8, 3.5)}M2.5 20c.6-3.3 3.2-5 6.5-5s5.9 1.7 6.5 5M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 15.3c1.7.7 2.8 2.3 3 4.7`,
  clock: `${c(12, 12, 9)}M12 7v5l3.5 2`,
  search: `${c(11, 11, 7)}M20.5 20.5 16 16`,
  sliders: `M4 7h10M18 7h2M4 17h4M12 17h8${c(16, 7, 2)}${c(10, 17, 2)}`,
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16ZM10 20.5a2 2 0 0 0 4 0',
  'chevron-left': 'M15 5l-7 7 7 7',
  'chevron-right': 'M9 5l7 7-7 7',
  'arrow-right': 'M4 12h16M14 6l6 6-6 6',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  'check-circle': `${c(12, 12, 9)}M8 12.3l2.8 2.8L16.2 9.5`,
  x: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  logout: 'M14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14M10 8l-4 4 4 4M6 12h10',
  edit: 'M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4ZM13.5 6.5l4 4',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 12.5A1.5 1.5 0 0 0 8.5 21h7a1.5 1.5 0 0 0 1.5-1.5L18 7M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7',
  info: `${c(12, 12, 9)}M12 11v5.5M12 7.6v.4`,
  phone: 'M5 4h3.5l1.8 4.5-2.3 1.5a11 11 0 0 0 6 6l1.5-2.3L20 15.5V19a1.5 1.5 0 0 1-1.6 1.5A16 16 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4Z',
  chat: 'M4 12a8 8 0 1 1 3.6 6.7L4 20l1.3-3.6A8 8 0 0 1 4 12Z',
  settings: `${c(12, 12, 3)}M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7`,
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  heart: 'M12 20s-7.5-4.4-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.6 12 20 12 20Z',
  pin: `M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1 1 13 0c0 5.4-6.5 11-6.5 11Z${c(12, 10, 2.3)}`,
  // categorias
  scissors: `${c(6.5, 6.5, 2.7)}${c(6.5, 17.5, 2.7)}M8.8 8 20 18M8.8 16 20 6`,
  nail: 'M10 3h4v4h-4V3ZM8 7h8a1 1 0 0 1 1 1v11a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V8a1 1 0 0 1 1-1ZM7 12h10',
  face: `${c(12, 12, 8.5)}M9 10.2v.3M15 10.2v.3M9 14.8c1.7 1.4 4.3 1.4 6 0`,
  brow: 'M3.5 10.5C7 7 13 6.2 20.5 8.5M5 15.5c2.2 1.7 4.6 2.5 7 2.5s4.8-.8 7-2.5M12 15.5v.01',
  brush: 'M14.5 3.5 20.5 9.5 13 17l-6-6 7.5-7.5ZM7 11l-3 3a2.1 2.1 0 0 0 0 3l2 2a2.1 2.1 0 0 0 3 0l3-3',
  drop: 'M12 3.5s6 6.3 6 10.5a6 6 0 0 1-12 0c0-4.2 6-10.5 6-10.5Z',
  sparkle: 'M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9L12 3ZM19 17l.7 1.8 1.8.7-1.8.7L19 22l-.7-1.8-1.8-.7 1.8-.7L19 17Z',
  grid: 'M4 4h6.5v6.5H4V4ZM13.5 4H20v6.5h-6.5V4ZM4 13.5h6.5V20H4v-6.5ZM13.5 13.5H20V20h-6.5v-6.5Z',
} as const;

export type IconName = keyof typeof ICONS;

@Component({
  selector: 'app-icon',
  template: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" [attr.stroke-width]="stroke()"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path [attr.d]="d()" />
    </svg>
  `,
  styles: `
    :host {
      display: inline-block;
      line-height: 0;
    }
    svg {
      width: 100%;
      height: 100%;
    }
  `,
})
export class Icon {
  readonly name = input.required<IconName>();
  readonly stroke = input(1.6);
  protected d = computed(() => ICONS[this.name()]);
}

/** Escolhe um ícone de categoria pelo nome do serviço. */
export function serviceIcon(name: string): IconName {
  const n = name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (/corte|cabelo|escova|tintura|color|mecha|progressiva|hidrata|penteado/.test(n)) return 'scissors';
  if (/unha|manicure|pedicure|esmalt|gel|alongamento de unha/.test(n)) return 'nail';
  if (/sobrancelha|cilio|design|henna/.test(n)) return 'brow';
  if (/maqui|make/.test(n)) return 'brush';
  if (/massag|relax|spa/.test(n)) return 'sparkle';
  if (/depila|cera|laser/.test(n)) return 'drop';
  if (/pele|limpeza|facial|rosto|peeling/.test(n)) return 'face';
  return 'sparkle';
}
