import { Component, DestroyRef, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Auth } from '../core/auth';
import { Catalog } from '../core/catalog';
import { Icon, IconName } from '../ui/icon';

interface NavItem {
  path: string;
  label: string;
  icon: IconName;
}

const CLIENT_NAV: NavItem[] = [
  { path: '/inicio', label: 'Início', icon: 'home' },
  { path: '/servicos', label: 'Serviços', icon: 'grid' },
  { path: '/meus-horarios', label: 'Agenda', icon: 'calendar-check' },
  { path: '/perfil', label: 'Perfil', icon: 'user' },
];

/** Dona: agenda e gestão do salão. */
const OWNER_NAV: NavItem[] = [
  { path: '/admin/agenda', label: 'Agenda', icon: 'calendar' },
  { path: '/admin/servicos', label: 'Serviços', icon: 'scissors' },
  { path: '/admin/equipe', label: 'Equipe', icon: 'users' },
  { path: '/admin/clientes', label: 'Clientes', icon: 'list' },
  { path: '/perfil', label: 'Perfil', icon: 'user' },
];

/** Admin: o mesmo, com Sistema (usuários, cargos, logs, dados) no lugar de Clientes. */
const ADMIN_NAV: NavItem[] = [
  { path: '/admin/agenda', label: 'Agenda', icon: 'calendar' },
  { path: '/admin/servicos', label: 'Serviços', icon: 'scissors' },
  { path: '/admin/equipe', label: 'Equipe', icon: 'users' },
  { path: '/admin/sistema', label: 'Sistema', icon: 'sliders' },
  { path: '/perfil', label: 'Perfil', icon: 'user' },
];

/** Quanto rolar (px) antes de esconder/mostrar o menu, para não piscar com toques leves. */
const SCROLL_DELTA = 6;

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon],
  template: `
    <main><router-outlet /></main>

    <nav #navBar class="bottom" (transitionend)="queueTone()" [class.hidden]="hidden()" [class.on-dark]="onDark()" aria-label="Navegação principal">
      @for (item of nav(); track item.path) {
        <a [routerLink]="item.path" routerLinkActive="active" #rla="routerLinkActive"
          [attr.aria-current]="rla.isActive ? 'page' : null">
          <app-icon [name]="item.icon" [stroke]="rla.isActive ? 2 : 1.6" />
          <span>{{ item.label }}</span>
        </a>
      }
    </nav>
  `,
  styles: `
    /* O conteúdo nunca passa da largura da tela (efeitos que vazam, como os fogos, são recortados nas laterais). */
    main {
      display: block;
      overflow-x: clip;
    }
    /*
     * Vidro desfocado (backdrop-filter: blur), flutuante e arredondado. Por cima, o CSS dá o
     * acabamento: borda brilhante, reflexo que desliza com a rolagem (--shine) e sombras internas.
     */
    .bottom {
      position: fixed;
      left: 50%;
      bottom: calc(var(--safe-bottom) + 12px);
      z-index: 20;
      display: flex;
      gap: 4px;
      width: min(520px, calc(100% - 24px));
      height: 64px;
      padding: 6px;
      transform: translateX(-50%);
      isolation: isolate;
      border-radius: 32px;
      background:
        radial-gradient(120% 140% at 50% -20%, rgb(255 255 255 / 30%), transparent 60%),
        linear-gradient(180deg, rgb(255 255 255 / 52%), rgb(235 228 225 / 38%));
      backdrop-filter: blur(22px) saturate(180%);
      -webkit-backdrop-filter: blur(22px) saturate(180%);
      box-shadow:
        /* espessura do vidro: bordas internas mais claras, como luz curvando na lente */
        inset 0 0 0 1px rgb(255 255 255 / 22%),
        inset 0 1.5px 1px rgb(255 255 255 / 95%),
        inset 0 -1.5px 1px rgb(255 255 255 / 35%),
        inset 2px 0 3px -1px rgb(255 255 255 / 45%),
        inset -2px 0 3px -1px rgb(255 255 255 / 45%),
        inset 0 0 10px rgb(255 255 255 / 10%),
        /* profundidade: leve sombra interna embaixo e sombra projetada */
        inset 0 -10px 18px -12px rgb(29 28 37 / 12%),
        0 1px 1px rgb(29 28 37 / 6%),
        0 12px 32px rgb(29 28 37 / 16%);
      transition: transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.25s;
    }
    /* Borda com brilho variável (mais forte nos cantos de cima, como reflexo real). */
    .bottom::before {
      content: '';
      position: absolute;
      inset: 0;
      z-index: -1;
      padding: 1.5px;
      border-radius: inherit;
      background: linear-gradient(
        135deg,
        rgb(255 255 255 / 95%) 0%,
        rgb(255 255 255 / 20%) 30%,
        rgb(255 255 255 / 5%) 50%,
        rgb(255 255 255 / 25%) 70%,
        rgb(255 255 255 / 85%) 100%
      );
      -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
      -webkit-mask-composite: xor;
      mask-composite: exclude;
      pointer-events: none;
    }
    /* Reflexo especular: faixa de luz que desliza conforme a página rola. */
    .bottom::after {
      content: '';
      position: absolute;
      inset: 2px;
      z-index: -1;
      border-radius: inherit;
      background: linear-gradient(
        105deg,
        transparent calc(var(--shine, 30%) - 18%),
        rgb(255 255 255 / 30%) var(--shine, 30%),
        transparent calc(var(--shine, 30%) + 18%)
      );
      mix-blend-mode: soft-light;
      pointer-events: none;
      transition: background 0.4s ease-out;
    }
    .bottom.hidden {
      transform: translate(-50%, calc(100% + 24px + var(--safe-bottom)));
      opacity: 0;
      pointer-events: none;
    }
    .bottom a {
      position: relative;
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 2px;
      min-width: 0;
      border-radius: 22px;
      color: var(--muted);
      font-size: 0.68rem;
      font-weight: 600;
      text-decoration: none;
      transition: background 0.2s, color 0.2s;
    }
    .bottom a span {
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .bottom app-icon {
      width: 22px;
      height: 22px;
    }
    .bottom a {
      text-shadow: 0 0 6px rgb(255 255 255 / 70%);
      transition: background 0.2s, color 0.25s, text-shadow 0.25s;
    }
    /* Sobre fundo escuro o conteúdo do vidro fica claro, como no vidro da Apple. */
    .bottom.on-dark a {
      color: rgb(235 228 225 / 78%);
      text-shadow: 0 0 6px rgb(29 28 37 / 60%);
    }
    .bottom.on-dark a.active {
      background: radial-gradient(100% 120% at 50% 0%, rgb(255 255 255 / 30%), rgb(255 255 255 / 8%) 70%);
      color: var(--pearl);
    }
    /* Item ativo: uma "gota" de vidro dentro do vidro. */
    .bottom a.active {
      background:
        radial-gradient(100% 120% at 50% 0%, rgb(255 255 255 / 70%), rgb(255 255 255 / 30%) 70%);
      box-shadow:
        inset 0 1px 1px rgb(255 255 255 / 95%),
        inset 0 -1px 2px rgb(29 28 37 / 8%),
        inset 0 0 8px rgb(255 255 255 / 40%),
        0 2px 8px rgb(29 28 37 / 10%);
      color: var(--ink);
      font-weight: 800;
    }
    .bottom a.active app-icon {
      color: var(--accent);
    }
    @media (prefers-reduced-motion: reduce) {
      .bottom {
        transition: none;
      }
    }
  `,
})
export class Shell {
  private auth = inject(Auth);
  protected nav = computed(() => (this.auth.isAdmin() ? ADMIN_NAV : this.auth.isStaff() ? OWNER_NAV : CLIENT_NAV));
  protected hidden = signal(false);
  protected onDark = signal(false);
  private navEl = viewChild<ElementRef<HTMLElement>>('navBar');
  private toneQueued = false;

  /** Também chamado ao fim da animação de mostrar/esconder, quando o menu já está no lugar. */
  protected queueTone() {
    if (this.toneQueued) return;
    this.toneQueued = true;
    requestAnimationFrame(() => {
      this.toneQueued = false;
      const nav = this.navEl()?.nativeElement;
      if (nav && !this.hidden()) this.onDark.set(isDarkBehind(nav));
    });
  }

  constructor() {
    inject(Catalog)
      .settings()
      .then((s) => (document.title = s.salonName))
      .catch(() => {});

    // Some ao rolar para baixo; volta ao rolar para cima, perto do topo ou no fim da página.
    let lastY = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      // Reflexo desliza de um lado a outro conforme a rolagem (sem passar pelo Angular).
      const shine = 10 + ((y / 6) % 160);
      this.navEl()?.nativeElement.style.setProperty('--shine', `${shine > 90 ? 180 - shine : shine}%`);
      const atBottom = window.innerHeight + y >= document.documentElement.scrollHeight - 4;
      if (y < 40 || atBottom) this.hidden.set(false);
      else if (y > lastY + SCROLL_DELTA) this.hidden.set(true);
      else if (y < lastY - SCROLL_DELTA) this.hidden.set(false);
      else return;
      lastY = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    // Tom adaptativo: verifica (no máximo 1x por frame) se o que está atrás do menu é escuro.
    const queueTone = () => this.queueTone();
    window.addEventListener('scroll', queueTone, { passive: true });
    window.addEventListener('resize', queueTone, { passive: true });

    // Ao trocar de tela, o menu sempre reaparece.
    const sub = inject(Router).events.subscribe((e) => {
      if (e instanceof NavigationEnd) {
        this.hidden.set(false);
        lastY = window.scrollY;
        setTimeout(queueTone, 50);
      }
    });

    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('scroll', queueTone);
      window.removeEventListener('resize', queueTone);
      sub.unsubscribe();
    });
  }
}

/** Amostra 3 pontos atrás do menu e diz se a maioria tem fundo escuro. */
function isDarkBehind(nav: HTMLElement): boolean {
  const rect = nav.getBoundingClientRect();
  const y = rect.top + rect.height / 2;
  let dark = 0;
  for (const x of [rect.left + rect.width * 0.2, rect.left + rect.width / 2, rect.left + rect.width * 0.8]) {
    const el = document.elementsFromPoint(x, y).find((e) => !nav.contains(e));
    if (el && luminanceOf(el) < 0.35) dark++;
  }
  return dark >= 2;
}

/** Luminância (0–1) do primeiro fundo opaco subindo a partir do elemento. */
function luminanceOf(start: Element): number {
  for (let el: Element | null = start; el; el = el.parentElement) {
    const m = getComputedStyle(el).backgroundColor.match(/[\d.]+/g);
    if (!m) continue;
    const [r, g, b, a = '1'] = m;
    if (Number(a) < 0.5) continue;
    return (0.2126 * Number(r) + 0.7152 * Number(g) + 0.0722 * Number(b)) / 255;
  }
  return 1;
}
