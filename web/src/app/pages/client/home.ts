import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { errorMessage } from '../../core/api';
import { Auth } from '../../core/auth';
import { Catalog } from '../../core/catalog';
import { formatDuration, formatMoney } from '../../core/format';
import { Service } from '../../core/models';
import { Toast } from '../../core/toast';
import { Icon, serviceIcon } from '../../ui/icon';
import { Logo } from '../../ui/logo';
import { Thumb } from '../../ui/thumb';

@Component({
  selector: 'app-home',
  imports: [FormsModule, RouterLink, Icon, Logo, Thumb],
  template: `
    <div class="page">
      <header class="top">
        <div class="brand">
          <app-logo class="logo" />
          <span class="serif name">{{ salonName() }}</span>
        </div>
        <a class="icon-btn" routerLink="/meus-horarios" aria-label="Meus agendamentos">
          <app-icon name="bell" />
        </a>
      </header>

      <p class="hello">Olá, <strong>{{ firstName() }}</strong></p>

      <label class="search">
        <app-icon name="search" />
        <input type="search" placeholder="Buscar serviço" aria-label="Buscar serviço" [(ngModel)]="q" />
      </label>

      @if (!q) {
        <section class="banner">
          <div class="text">
            <p class="serif title">Reserve um momento<br />só seu</p>
            <button class="btn sm" type="button" (click)="scrollToServices()">
              Agendar <app-icon name="arrow-right" />
            </button>
          </div>
          @if (heroImage(); as img) {
            <img [src]="img" alt="" />
          } @else {
            <app-logo class="banner-art" [stroke]="1" />
          }
        </section>

        @if (services()?.length) {
          <div class="cats" role="list">
            @for (s of services()!.slice(0, 7); track s.id) {
              <a class="cat" role="listitem" [routerLink]="['/servico', s.id]">
                <span class="cat-icon"><app-icon [name]="icon(s.name)" [stroke]="1.4" /></span>
                <span class="cat-label">{{ s.name }}</span>
              </a>
            }
            @if (services()!.length > 7) {
              <button class="cat" type="button" (click)="scrollToServices()">
                <span class="cat-icon"><app-icon name="grid" [stroke]="1.4" /></span>
                <span class="cat-label">Todos</span>
              </button>
            }
          </div>
        }
      }

      <h2 class="section-title" id="servicos">{{ q ? 'Resultados' : 'Serviços' }}</h2>
      @if (services() === null) {
        <div class="spinner"></div>
      } @else {
        <div class="stack">
          @for (s of filtered(); track s.id) {
            <a class="option" [routerLink]="['/servico', s.id]">
              <app-thumb [name]="s.name" [imageUrl]="s.imageUrl" />
              <div class="grow">
                <div class="title">{{ s.name }}</div>
                <div class="price">{{ money(s.priceCents) }}</div>
                <div class="muted small">{{ duration(s.durationMin) }}</div>
              </div>
              <app-icon class="chev" name="chevron-right" />
            </a>
          } @empty {
            <p class="empty">Nenhum serviço encontrado.</p>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .top {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .logo {
      width: 34px;
      height: 26px;
      color: var(--mocha);
    }
    .name {
      font-size: 1.45rem;
    }
    .hello {
      margin: 1rem 0 0.75rem;
      color: var(--muted);
    }
    .hello strong {
      color: var(--text);
    }
    .banner {
      position: relative;
      display: flex;
      align-items: stretch;
      min-height: 150px;
      margin-top: 1rem;
      overflow: hidden;
      border-radius: 22px;
      background: linear-gradient(120deg, #f1dfd6 0%, #e7c8ba 100%);
    }
    .banner .text {
      position: relative;
      z-index: 1;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: flex-start;
      gap: 0.85rem;
      padding: 1.25rem;
    }
    .banner .title {
      margin: 0;
      font-size: 1.45rem;
      line-height: 1.15;
      color: var(--ink);
    }
    .banner img {
      position: absolute;
      inset: 0 0 0 auto;
      width: 48%;
      height: 100%;
      object-fit: cover;
      mask-image: linear-gradient(90deg, transparent, #000 35%);
    }
    .banner-art {
      position: absolute;
      right: -14px;
      bottom: -10px;
      width: 170px;
      height: 130px;
      color: rgb(107 70 55 / 28%);
    }
    .cats {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 0.9rem 0.5rem;
      margin-top: 1.25rem;
    }
    .cat {
      display: grid;
      justify-items: center;
      gap: 0.35rem;
      padding: 0;
      border: 0;
      background: none;
      color: var(--text);
      font: inherit;
      text-decoration: none;
      cursor: pointer;
    }
    .cat-icon {
      display: grid;
      place-items: center;
      width: 58px;
      height: 58px;
      border-radius: 18px;
      background: var(--soft);
      color: var(--brown);
      transition: background 0.15s;
    }
    .cat:hover .cat-icon {
      background: var(--blush);
    }
    .cat-icon app-icon {
      width: 28px;
      height: 28px;
    }
    .cat-label {
      max-width: 100%;
      overflow: hidden;
      font-size: 0.72rem;
      font-weight: 600;
      text-align: center;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .chev {
      width: 18px;
      height: 18px;
      color: var(--muted);
    }
  `,
})
export class Home {
  private catalog = inject(Catalog);
  private auth = inject(Auth);
  protected money = formatMoney;
  protected duration = formatDuration;
  protected icon = serviceIcon;

  protected services = signal<Service[] | null>(null);
  protected salonName = signal('');
  protected q = '';

  protected firstName = computed(() => this.auth.user()?.name.split(' ')[0] ?? '');
  protected heroImage = computed(() => this.services()?.find((s) => s.imageUrl)?.imageUrl ?? null);

  constructor() {
    const toast = inject(Toast);
    this.catalog.services().then(
      (s) => this.services.set(s),
      (e) => {
        this.services.set([]);
        toast.error(errorMessage(e));
      },
    );
    this.catalog.settings().then((s) => this.salonName.set(s.salonName), () => {});
  }

  protected filtered() {
    const term = normalize(this.q.trim());
    const list = this.services() ?? [];
    return term ? list.filter((s) => normalize(`${s.name} ${s.description ?? ''}`).includes(term)) : list;
  }

  protected scrollToServices() {
    document.getElementById('servicos')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function normalize(s: string) {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}
