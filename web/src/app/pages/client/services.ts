import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { errorMessage } from '../../core/api';
import { Catalog } from '../../core/catalog';
import { formatDuration, formatMoney } from '../../core/format';
import { Service } from '../../core/models';
import { Toast } from '../../core/toast';
import { injectBack } from '../../core/back';
import { Icon } from '../../ui/icon';
import { Thumb } from '../../ui/thumb';

const categoryOf = (s: Service) => s.category?.trim() ?? '';

@Component({
  selector: 'app-services',
  imports: [FormsModule, RouterLink, Icon, Thumb],
  template: `
    <!-- Topo em Pearl, contínuo com a barra de status (sem bloco escuro). -->
    <header class="hero">
      <button class="icon-btn" type="button" aria-label="Voltar" (click)="back()">
        <app-icon name="chevron-left" />
      </button>
      <h1 class="serif">Nossos serviços</h1>
      <p>Encontre o serviço perfeito para você</p>
    </header>

    <div class="sheet">
      <div class="search-row">
        <label class="search">
          <app-icon name="search" />
          <input type="search" placeholder="Buscar serviços..." aria-label="Buscar serviço"
            [ngModel]="term()" (ngModelChange)="term.set($event)" />
        </label>
        <button class="filter-btn" type="button" aria-label="Filtrar por categoria"
          [class.on]="showFilters()" [attr.aria-expanded]="showFilters()" (click)="toggleFilters()">
          <app-icon name="sliders" />
          @if (category() && !showFilters()) { <span class="dot" aria-hidden="true"></span> }
        </button>
      </div>

      @if (showFilters() && categories().length) {
        <div class="chips" role="list">
          <button type="button" class="pill" [class.on]="!category()" (click)="setCategory('')">Todos</button>
          @for (c of categories(); track c) {
            <button type="button" class="pill" [class.on]="category() === c" [attr.aria-pressed]="category() === c" (click)="pick(c)">{{ c }}</button>
          }
        </div>
      }

      @if (services() === null) {
        <div class="spinner"></div>
      } @else {
        <ul class="list">
          @for (s of filtered(); track s.id) {
            <li>
              <a class="row-link" [routerLink]="['/servico', s.id]">
                <app-thumb [name]="s.name" [imageUrl]="s.imageUrl" />
                <span class="info">
                  <span class="name">{{ s.name }}</span>
                  <span class="sub">{{ categoryOf(s) || duration(s.durationMin) }}</span>
                  <span class="price">{{ money(s.priceCents) }}</span>
                </span>
              </a>
              <a class="btn accent sm" [routerLink]="['/servico', s.id]">Agendar</a>
            </li>
          } @empty {
            <li class="empty">Nenhum serviço encontrado.</li>
          }
        </ul>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      max-width: 560px;
      margin: 0 auto;
    }
    .hero {
      padding: calc(env(safe-area-inset-top, 0px) + 0.9rem) 1.1rem 1.1rem;
    }
    h1 {
      margin: 0.75rem 0 0.2rem;
      font-size: 2.1rem;
      line-height: 1.1;
    }
    .hero p {
      margin: 0;
      color: var(--muted);
    }
    .sheet {
      padding: 0 1.1rem calc(var(--nav-h) + var(--safe-bottom) + 1.5rem);
    }
    .search-row {
      display: flex;
      gap: 0.6rem;
    }
    .search {
      flex: 1;
    }
    .search input {
      border-radius: 14px;
      box-shadow: var(--shadow);
    }
    .filter-btn {
      display: grid;
      place-items: center;
      flex: none;
      width: 48px;
      height: 48px;
      border: 1px solid var(--border);
      border-radius: 14px;
      background: var(--surface);
      color: var(--ink);
      box-shadow: var(--shadow);
      cursor: pointer;
    }
    .filter-btn {
      position: relative;
    }
    /* Filtro fechado mas com categoria escolhida: pontinho de aviso. */
    .dot {
      position: absolute;
      top: 9px;
      right: 9px;
      width: 8px;
      height: 8px;
      border: 2px solid var(--surface);
      border-radius: 50%;
      background: var(--accent);
      box-sizing: content-box;
    }
    .filter-btn.on {
      border-color: var(--ink);
      background: var(--ink);
      color: var(--on-ink);
    }
    .filter-btn app-icon {
      width: 20px;
      height: 20px;
    }
    .chips {
      display: flex;
      gap: 0.5rem;
      margin: 0.9rem -1.1rem 0;
      padding: 0 1.1rem 0.25rem;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .chips::-webkit-scrollbar {
      display: none;
    }
    .pill {
      flex: none;
      min-height: 36px;
      padding: 0 0.95rem;
      border: 1px solid var(--border);
      border-radius: 999px;
      background: var(--surface);
      color: var(--text);
      font: inherit;
      font-size: 0.85rem;
      font-weight: 600;
      cursor: pointer;
    }
    .pill.on {
      border-color: var(--ink);
      background: var(--ink);
      color: var(--on-ink);
    }
    .list {
      margin: 1rem 0 0;
      padding: 0 0.9rem;
      list-style: none;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
      box-shadow: var(--shadow);
    }
    li {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.9rem 0;
    }
    li + li {
      border-top: 1px solid var(--border);
    }
    .row-link {
      display: flex;
      align-items: center;
      flex: 1;
      gap: 0.85rem;
      min-width: 0;
      color: var(--text);
      text-decoration: none;
      --thumb: 68px;
    }
    .info {
      display: grid;
      min-width: 0;
    }
    .name {
      font-weight: 700;
      line-height: 1.25;
    }
    .sub {
      overflow: hidden;
      color: var(--muted);
      font-size: 0.78rem;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .price {
      margin-top: 0.2rem;
      color: var(--accent-text);
      font-weight: 800;
    }
    .btn.sm {
      flex: none;
    }
    .empty {
      justify-content: center;
      padding: 2rem 0;
      color: var(--muted);
    }
  `,
})
export class Services {
  /** Query params (?q=...&cat=...) chegam como inputs. */
  readonly q = input('');
  readonly cat = input('');

  private router = inject(Router);
  protected money = formatMoney;
  protected duration = formatDuration;

  protected services = signal<Service[] | null>(null);
  protected term = signal('');
  protected category = signal('');
  protected showFilters = signal(false);

  protected categories = computed(() => [...new Set((this.services() ?? []).map(categoryOf).filter(Boolean))]);
  protected filtered = computed(() => {
    const t = normalize(this.term().trim());
    const c = this.category();
    return (this.services() ?? []).filter(
      (s) => (!c || categoryOf(s) === c) && (!t || normalize(`${s.name} ${s.category ?? ''} ${s.description ?? ''}`).includes(t)),
    );
  });

  constructor() {
    // Separados: trocar a categoria (que mexe no endereço) não apaga o que foi digitado na busca.
    effect(() => this.term.set(this.q() ?? ''));
    effect(() => {
      this.category.set(this.cat() ?? '');
      // Chegou com categoria no endereço (ex.: atalho da home): já mostra os filtros abertos.
      if (this.cat()) this.showFilters.set(true);
    });
    const toast = inject(Toast);
    inject(Catalog)
      .services()
      .then(
        (s) => this.services.set(s),
        (e) => {
          this.services.set([]);
          toast.error(errorMessage(e));
        },
      );
  }

  /** Abre/fecha as categorias. Fechar também tira o filtro escolhido. */
  protected toggleFilters() {
    if (this.showFilters()) {
      this.showFilters.set(false);
      this.setCategory('');
    } else {
      this.showFilters.set(true);
    }
  }

  /** Tocar de novo na categoria marcada desmarca. */
  protected pick(c: string) {
    this.setCategory(this.category() === c ? '' : c);
  }

  protected setCategory(c: string) {
    this.category.set(c);
    // Mantém o endereço em dia (?cat=), para o "voltar" não trazer o filtro antigo de volta.
    this.router.navigate([], { queryParams: { cat: c || null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected categoryOf(s: Service) {
    return categoryOf(s);
  }

  private goBack = injectBack();

  protected back() {
    this.goBack('/inicio');
  }
}

function normalize(s: string) {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}
