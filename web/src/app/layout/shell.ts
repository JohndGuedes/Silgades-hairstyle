import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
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
  { path: '/meus-horarios', label: 'Agendamentos', icon: 'calendar-check' },
  { path: '/perfil', label: 'Perfil', icon: 'user' },
];

const ADMIN_NAV: NavItem[] = [
  { path: '/admin/agenda', label: 'Agenda', icon: 'calendar' },
  { path: '/admin/servicos', label: 'Serviços', icon: 'scissors' },
  { path: '/admin/equipe', label: 'Equipe', icon: 'users' },
  { path: '/admin/clientes', label: 'Clientes', icon: 'list' },
  { path: '/perfil', label: 'Perfil', icon: 'user' },
];

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon],
  template: `
    <main><router-outlet /></main>

    <nav class="bottom" aria-label="Navegação principal">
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
    .bottom {
      position: fixed;
      inset: auto 0 0 0;
      z-index: 20;
      display: flex;
      height: calc(var(--nav-h) + var(--safe-bottom));
      padding: 0 0.5rem var(--safe-bottom);
      background: rgb(255 255 255 / 94%);
      backdrop-filter: blur(12px);
      border-top: 1px solid var(--border);
    }
    .bottom a {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 3px;
      color: var(--muted);
      font-size: 0.7rem;
      font-weight: 600;
      text-decoration: none;
    }
    .bottom app-icon {
      width: 23px;
      height: 23px;
    }
    .bottom a.active {
      color: var(--ink);
      font-weight: 800;
    }
    @media (min-width: 720px) {
      .bottom {
        left: 50%;
        right: auto;
        bottom: 14px;
        width: 520px;
        height: var(--nav-h);
        padding-bottom: 0;
        transform: translateX(-50%);
        border: 1px solid var(--border);
        border-radius: 22px;
        box-shadow: var(--shadow);
      }
    }
  `,
})
export class Shell {
  private auth = inject(Auth);
  protected nav = computed(() => (this.auth.isAdmin() ? ADMIN_NAV : CLIENT_NAV));

  constructor() {
    inject(Catalog)
      .settings()
      .then((s) => (document.title = s.salonName))
      .catch(() => {});
  }
}
