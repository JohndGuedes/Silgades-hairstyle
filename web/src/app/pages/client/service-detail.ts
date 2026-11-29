import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { errorMessage } from '../../core/api';
import { Catalog } from '../../core/catalog';
import { formatDuration, formatMoney, initials } from '../../core/format';
import { Professional, Service } from '../../core/models';
import { Toast } from '../../core/toast';
import { Icon, serviceIcon } from '../../ui/icon';

@Component({
  selector: 'app-service-detail',
  imports: [RouterLink, Icon],
  template: `
    @if (service(); as s) {
      <div class="hero" [class.photo]="!!s.imageUrl">
        @if (s.imageUrl) {
          <img [src]="s.imageUrl" [alt]="s.name" />
        } @else {
          <app-icon class="hero-icon" [name]="icon(s.name)" [stroke]="1" />
        }
        <a class="icon-btn back" routerLink="/inicio" aria-label="Voltar"><app-icon name="chevron-left" /></a>
      </div>

      <div class="sheet">
        <h1 class="display">{{ s.name }}</h1>
        <div class="meta">
          <span class="price">{{ money(s.priceCents) }}</span>
          <span class="muted"><app-icon name="clock" /> {{ duration(s.durationMin) }}</span>
        </div>
        @if (s.description) {
          <p class="muted desc">{{ s.description }}</p>
        }

        <h2 class="section-title">Profissionais</h2>
        @if (pros() === null) {
          <div class="spinner"></div>
        } @else {
          <div class="pros">
            @for (p of pros(); track p.id) {
              <button type="button" class="pro" [class.selected]="chosen()?.id === p.id"
                [attr.aria-pressed]="chosen()?.id === p.id" (click)="chosen.set(p)">
                <span class="avatar big">
                  @if (p.imageUrl) {
                    <img [src]="p.imageUrl" [alt]="p.name" />
                  } @else {
                    {{ initials(p.name) }}
                  }
                </span>
                <strong>{{ p.name }}</strong>
                @if (p.bio) {
                  <span class="muted small bio">{{ p.bio }}</span>
                }
                @if (chosen()?.id === p.id) {
                  <span class="tick"><app-icon name="check" [stroke]="2.4" /></span>
                }
              </button>
            } @empty {
              <p class="muted">Nenhum profissional disponível para este serviço no momento.</p>
            }
          </div>
        }

        <div class="sticky-cta">
          <button class="btn block" type="button" [disabled]="!chosen()" (click)="next()">
            {{ chosen() ? 'Agendar com ' + firstName() : 'Escolha um profissional' }}
          </button>
        </div>
      </div>
    } @else if (notFound()) {
      <div class="page">
        <p class="empty">Serviço não encontrado.</p>
        <a class="btn block" routerLink="/inicio">Voltar ao início</a>
      </div>
    } @else {
      <div class="spinner"></div>
    }
  `,
  styles: `
    :host {
      display: block;
      max-width: 560px;
      margin: 0 auto;
    }
    .hero {
      position: relative;
      display: grid;
      place-items: center;
      height: 300px;
      background: linear-gradient(160deg, #f1dfd6, #dcb6a5);
      color: rgb(107 70 55 / 45%);
    }
    .hero img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .hero-icon {
      width: 120px;
      height: 120px;
    }
    .back {
      position: absolute;
      top: calc(env(safe-area-inset-top, 0px) + 1rem);
      left: 1rem;
      border: 0;
      background: rgb(255 255 255 / 85%);
      backdrop-filter: blur(6px);
    }
    .sheet {
      position: relative;
      margin-top: -28px;
      padding: 1.5rem 1.1rem calc(var(--nav-h) + var(--safe-bottom) + 1.5rem);
      border-radius: 28px 28px 0 0;
      background: var(--bg);
    }
    h1 {
      margin: 0 0 0.35rem;
    }
    .meta {
      display: flex;
      align-items: center;
      gap: 1rem;
    }
    .meta .price {
      font-size: 1.35rem;
    }
    .meta .muted {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
    }
    .meta app-icon {
      width: 16px;
      height: 16px;
    }
    .desc {
      margin-top: 0.75rem;
    }
    .pros {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
      gap: 0.75rem;
    }
    .pro {
      position: relative;
      display: grid;
      justify-items: center;
      gap: 0.35rem;
      padding: 1rem 0.75rem;
      border: 1.5px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
      color: inherit;
      font: inherit;
      text-align: center;
      cursor: pointer;
      transition: border-color 0.15s;
    }
    .pro.selected {
      border-color: var(--ink);
    }
    .avatar.big {
      width: 72px;
      height: 72px;
      font-size: 1.3rem;
    }
    .bio {
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .tick {
      position: absolute;
      top: 0.6rem;
      right: 0.6rem;
      display: grid;
      place-items: center;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: var(--ink);
      color: #fff;
    }
    .tick app-icon {
      width: 13px;
      height: 13px;
    }
  `,
})
export class ServiceDetail implements OnInit {
  readonly id = input.required<string>();
  private catalog = inject(Catalog);
  private router = inject(Router);
  private toast = inject(Toast);
  protected money = formatMoney;
  protected duration = formatDuration;
  protected initials = initials;
  protected icon = serviceIcon;

  protected service = signal<Service | null>(null);
  protected notFound = signal(false);
  protected pros = signal<Professional[] | null>(null);
  protected chosen = signal<Professional | null>(null);
  protected firstName = computed(() => this.chosen()?.name.split(' ')[0] ?? '');

  async ngOnInit() {
    try {
      const s = await this.catalog.service(this.id());
      if (!s) {
        this.notFound.set(true);
        return;
      }
      this.service.set(s);
      const pros = await this.catalog.professionals(s.id);
      this.pros.set(pros);
      if (pros.length === 1) this.chosen.set(pros[0]);
    } catch (e) {
      this.pros.set([]);
      this.toast.error(errorMessage(e));
    }
  }

  protected next() {
    this.router.navigate(['/agendar', this.service()!.id, this.chosen()!.id]);
  }
}
