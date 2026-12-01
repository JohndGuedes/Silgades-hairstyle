import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { errorMessage } from '../../core/api';
import { Catalog } from '../../core/catalog';
import { formatDuration, formatMoney, initials } from '../../core/format';
import { Professional, Service } from '../../core/models';
import { Toast } from '../../core/toast';
import { injectBack } from '../../core/back';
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
        <button class="icon-btn back" type="button" aria-label="Voltar" (click)="back()"><app-icon name="chevron-left" /></button>
      </div>

      <div class="sheet">
        @if (category()) {
          <p class="eyebrow">{{ category() }}</p>
        }
        <div class="title-row">
          <h1>{{ s.name }}</h1>
          <span class="price">{{ money(s.priceCents) }}</span>
        </div>

        <div class="stats">
          <div class="stat">
            <span class="stat-icon"><app-icon name="clock" /></span>
            <strong>{{ duration(s.durationMin) }}</strong>
            <span class="muted small">Duração</span>
          </div>
          <div class="stat">
            <span class="stat-icon"><app-icon name="user" /></span>
            <strong>{{ proLabel() }}</strong>
            <span class="muted small">Profissional</span>
          </div>
        </div>

        <h2 class="about-title">Sobre este serviço</h2>
        <p class="muted about">{{ about() }}</p>

        @if (pros() === null) {
          <div class="spinner"></div>
        } @else if (pros()!.length > 1) {
          <h2 class="about-title">Escolha o profissional</h2>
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
            }
          </div>
        } @else if (!pros()!.length) {
          <p class="muted">Nenhum profissional disponível para este serviço no momento.</p>
        }

        <div class="sticky-cta">
          <button class="btn accent block big" type="button" [disabled]="!chosen()" (click)="next()">
            {{ chosen() ? 'Agendar agora' : 'Escolha um profissional' }}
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
      height: 340px;
      background: linear-gradient(160deg, var(--soft), var(--sand));
      color: rgb(29 28 37 / 22%);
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
      background: rgb(247 243 241 / 88%);
      backdrop-filter: blur(6px);
    }
    .sheet {
      position: relative;
      margin-top: -28px;
      padding: 1.5rem 1.1rem calc(var(--nav-h) + var(--safe-bottom) + 1.5rem);
      border-radius: 28px 28px 0 0;
      background: var(--bg);
    }
    .title-row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 1rem;
    }
    h1 {
      margin: 0;
      font-size: 1.4rem;
    }
    .title-row .price {
      flex: none;
      color: var(--accent-text);
      font-size: 1.35rem;
    }
    .eyebrow {
      margin: 0 0 0.3rem;
      color: var(--muted);
      font-size: 0.75rem;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    .stats {
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: 1fr;
      margin: 1.4rem 0 0;
      padding-bottom: 1.25rem;
      border-bottom: 1px solid var(--border);
    }
    .stat {
      display: grid;
      justify-items: center;
      gap: 0.15rem;
      min-width: 0;
      padding: 0 0.25rem;
      text-align: center;
    }
    .stat-icon {
      display: grid;
      place-items: center;
      width: 38px;
      height: 38px;
      margin-bottom: 0.4rem;
      border-radius: 50%;
      background: var(--soft);
      color: var(--ink);
    }
    .stat-icon app-icon {
      width: 18px;
      height: 18px;
    }
    .stat strong {
      font-size: 1.05rem;
    }
    .clip {
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .about-title {
      margin: 1.25rem 0 0.4rem;
      font-size: 1.1rem;
    }
    .about {
      margin: 0;
      line-height: 1.6;
    }
    .btn.big {
      min-height: 56px;
      border-radius: 16px;
      font-size: 1.05rem;
    }
    .pros {
      display: grid;
      margin-top: 0.5rem;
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
      color: var(--on-ink);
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
  private salonName = signal('');

  protected category = computed(() => this.service()?.category?.trim() ?? '');
  /** Texto escrito pelo admin; sem ele, uma frase simples com a duração. */
  protected about = computed(() => {
    const s = this.service();
    if (!s) return '';
    const d = s.description?.trim();
    if (d) return d;
    const where = this.salonName() ? ` no ${this.salonName()}` : '';
    return `${s.name}${where}, com duração média de ${formatDuration(s.durationMin)}.`;
  });
  protected proLabel = computed(() => {
    const list = this.pros();
    if (!list) return '…';
    if (list.length === 1) return list[0].name;
    return list.length ? `${list.length} opções` : '—';
  });

  async ngOnInit() {
    this.catalog.settings().then((st) => this.salonName.set(st.salonName), () => {});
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

  private goBack = injectBack();

  protected back() {
    this.goBack('/inicio');
  }

  protected next() {
    this.router.navigate(['/agendar', this.service()!.id, this.chosen()!.id]);
  }
}
