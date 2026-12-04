import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api, errorMessage } from '../../core/api';
import { Auth } from '../../core/auth';
import { Catalog } from '../../core/catalog';
import { formatDuration, formatMoney, shortDate } from '../../core/format';
import { Appointment, Service } from '../../core/models';
import {
  AppNotification,
  buildNotifications,
  clearNotifications,
  dismissNotification,
  lastSeen,
  loadDismissed,
  markSeen,
  timeAgo,
  withoutDismissed,
} from '../../core/notifications';
import { Toast } from '../../core/toast';
import { Icon, serviceIcon } from '../../ui/icon';
import { SideSheet } from '../../ui/side-sheet';
import { SwipeDelete } from '../../ui/swipe-delete';
import { Thumb } from '../../ui/thumb';

@Component({
  selector: 'app-home',
  imports: [FormsModule, RouterLink, Icon, Thumb, SideSheet, SwipeDelete],
  template: `
    <div class="page">
      <header class="top">
        <div>
          <h1 class="serif hello">Olá, {{ firstName() }}</h1>
          <p class="muted welcome">Que bom te ver de novo!</p>
        </div>
        <button class="icon-btn bell" type="button" (click)="openNotifications()"
          [attr.aria-label]="unread() ? 'Notificações (' + unread() + ' novas)' : 'Notificações'">
          <app-icon name="bell" />
          @if (unread()) {
            <i class="dot"></i>
          }
        </button>
      </header>

      @if (unverified()) {
        <a class="verify" routerLink="/confirmar-email">
          <app-icon name="mail" />
          <span><strong>Confirme seu e-mail</strong> para poder agendar.</span>
          <app-icon name="chevron-right" class="chev" />
        </a>
      }

      <a class="salon-link" routerLink="/salao">
        <app-icon name="pin" />
        <span>Endereço, horários e contato do salão</span>
        <app-icon name="chevron-right" class="chev" />
      </a>

      <form class="search-row" (submit)="$event.preventDefault(); search()">
        <input type="search" placeholder="Buscar serviços..." aria-label="Buscar serviço" name="q" [(ngModel)]="q" />
        <button class="search-btn" type="submit" aria-label="Buscar"><app-icon name="search" /></button>
      </form>

      @if (services() === null) {
        <div class="spinner"></div>
      } @else {
        <div class="head">
          <h2>Oferta especial</h2>
        </div>
        <section class="offer">
          <!-- Clima de Ano Novo: estrelinhas piscando e fogos de artifício estourando. -->
          <div class="party" aria-hidden="true">
            @for (p of sparkles; track $index) {
              <i class="spark" [style.left.%]="p.x" [style.top.%]="p.y" [style.--s]="p.size + 'px'"
                [style.animation-delay.s]="p.delay" [style.animation-duration.s]="p.dur"></i>
            }
          </div>
          <!-- Fogos numa camada sem recorte: podem passar um pouco das bordas do banner. -->
          <div class="fireworks" aria-hidden="true">
            @for (f of fireworks; track $index) {
              <span class="firework" [class.magenta]="f.magenta" [style.left.%]="f.x" [style.top.%]="f.y"
                [style.--size]="f.size + 'px'" [style.--delay]="f.delay + 's'">
                @for (a of rays; track a) {
                  <i [style.--a]="a + 'deg'"></i>
                }
              </span>
            }
          </div>
          <div class="offer-text">
            @if (combos().length) {
              <span class="eyebrow">Combos especiais</span>
              <p class="serif offer-title">A partir de<br />{{ money(comboFrom()) }}</p>
              <a class="btn accent sm" routerLink="/servicos" [queryParams]="{ cat: combos()[0].category }">
                Ver combos
              </a>
            } @else {
              <span class="eyebrow">{{ salonName() }}</span>
              <p class="serif offer-title">Reserve um momento<br />só seu</p>
              <a class="btn accent sm" routerLink="/servicos">Agendar</a>
            }
          </div>
        </section>

        @if (popular().length) {
          <div class="head">
            <h2>Serviços em destaque</h2>
            <a routerLink="/servicos">Ver todos</a>
          </div>
          <div class="rail" role="list">
            @for (s of popular(); track s.id) {
              <a class="pop" role="listitem" [routerLink]="['/servico', s.id]">
                <span class="pop-shape" aria-hidden="true"><i class="top"></i><i class="body"></i><i class="curve"></i></span>
                <!-- Foto do serviço no quadradinho; sem foto, o ícone. -->
                <span class="pop-tile" [class.photo]="!!s.imageUrl">
                  @if (s.imageUrl) {
                    <img [src]="s.imageUrl" alt="" loading="lazy" />
                  } @else {
                    <app-icon [name]="icon(s.name)" [stroke]="1.5" />
                  }
                </span>
                <span class="pop-info">
                  <span class="pop-name">{{ s.name }}</span>
                  <span class="pop-sub">{{ s.category || duration(s.durationMin) }}</span>
                  <span class="pop-price">{{ money(s.priceCents) }}</span>
                </span>
                <span class="pop-btn">Agendar</span>
              </a>
            }
          </div>
        }

        @if (next(); as a) {
          <div class="head">
            <h2>Próximo horário</h2>
            <a routerLink="/meus-horarios">Ver todos</a>
          </div>
          <a class="card upcoming" routerLink="/meus-horarios">
            <app-thumb [name]="a.service.name" [imageUrl]="a.service.imageUrl" />
            <span class="up-body">
              <span class="up-name">{{ a.service.name }}</span>
              <span class="muted small">com {{ a.professional.name }}</span>
            </span>
            <span class="up-when">
              <span class="small muted">{{ short(a.date) }}</span>
              <span class="up-time">{{ a.time }}</span>
            </span>
          </a>
        }
      }

    </div>

    <!-- Notificações: página que entra da direita -->
    <app-side-sheet [open]="notifOpen()" title="Notificações" (closed)="notifOpen.set(false)">
      @if (notifications().length) {
        <div class="notifs-bar">
          <span>Arraste para a esquerda para apagar</span>
          <button type="button" class="clear-all" (click)="clearAll()">Limpar tudo</button>
        </div>
        <ul class="notifs">
          @for (n of notifications(); track n.id) {
            <li>
              <app-swipe-delete (removed)="dismiss(n)">
              <button type="button" class="notif" [class.new]="isNew(n)" (click)="openNotification()">
                <span class="notif-icon" [attr.data-kind]="n.kind"><app-icon [name]="n.icon" /></span>
                <span class="notif-text">
                  <span class="notif-title">{{ n.title }}</span>
                  <span class="notif-body">{{ n.body }}</span>
                </span>
                <span class="notif-time">{{ ago(n.at) }}</span>
              </button>
              </app-swipe-delete>
            </li>
          }
        </ul>
      } @else {
        <div class="empty">
          <app-icon class="empty-icon" name="bell" [stroke]="1.2" />
          <p>Nenhuma notificação por enquanto.</p>
        </div>
      }
    </app-side-sheet>
  `,
  styles: `
    .verify,
    .salon-link {
      display: flex;
      align-items: center;
      gap: 0.7rem;
      margin: 0 0 0.75rem;
      padding: 0.8rem 0.9rem;
      border-radius: var(--radius);
      color: var(--text);
      text-decoration: none;
      font-size: 0.92rem;
    }
    .verify {
      background: var(--ink);
      color: var(--on-ink);
    }
    .salon-link {
      border: 1px solid var(--border);
      background: var(--surface);
      font-weight: 600;
    }
    .verify span,
    .salon-link span {
      flex: 1;
    }
    .verify app-icon,
    .salon-link app-icon {
      flex: none;
      width: 20px;
      height: 20px;
    }
    .verify .chev,
    .salon-link .chev {
      width: 16px;
      height: 16px;
      opacity: 0.7;
    }
    .top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 1rem;
      padding-top: 0.5rem;
    }
    .bell {
      position: relative;
    }
    /* Notificações */
    .notifs-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      margin: 0 0 0.6rem;
      color: var(--muted);
      font-size: 0.78rem;
    }
    .clear-all {
      flex: none;
      padding: 0.35rem 0.1rem;
      border: 0;
      background: none;
      color: var(--text);
      font: inherit;
      font-size: 0.85rem;
      font-weight: 700;
      cursor: pointer;
    }
    .notifs {
      display: grid;
      gap: 0;
      margin: 0.25rem 0 0;
      padding: 0;
      list-style: none;
    }
    .notif {
      position: relative;
      display: flex;
      align-items: flex-start;
      gap: 0.8rem;
      width: 100%;
      padding: 0.85rem;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
      color: var(--text);
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    /* Não lida: ponto magenta no canto. */
    .notif.new::after {
      content: '';
      position: absolute;
      top: 0.9rem;
      right: 0.9rem;
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--accent);
    }
    .notif-icon {
      display: grid;
      place-items: center;
      flex: none;
      width: 40px;
      height: 40px;
      border-radius: 12px;
      background: var(--soft);
      color: var(--ink);
    }
    .notif-icon[data-kind='cancelled'],
    .notif-icon[data-kind='no_show'] {
      color: var(--muted);
    }
    .notif-icon app-icon {
      width: 19px;
      height: 19px;
    }
    .notif-text {
      display: grid;
      flex: 1;
      gap: 0.1rem;
      min-width: 0;
      padding-right: 0.75rem;
    }
    .notif-title {
      font-weight: 700;
    }
    .notif-body {
      color: var(--muted);
      font-size: 0.85rem;
      line-height: 1.4;
    }
    .notif-time {
      flex: none;
      margin-top: 1.1rem;
      color: var(--muted);
      font-size: 0.72rem;
      white-space: nowrap;
    }
    .empty-icon {
      width: 56px;
      height: 56px;
      margin-bottom: 0.5rem;
      color: var(--sand);
    }
    .dot {
      position: absolute;
      top: 9px;
      right: 10px;
      width: 8px;
      height: 8px;
      border: 2px solid var(--surface);
      border-radius: 50%;
      background: var(--accent);
    }
    .hello {
      margin: 0 0 0.15rem;
      font-size: 2.1rem;
      line-height: 1.1;
    }
    .welcome {
      margin: 0;
    }

    .search-row {
      display: flex;
      gap: 0.6rem;
      margin-top: 1.25rem;
    }
    .search-row input {
      flex: 1;
      border-radius: 14px;
      box-shadow: var(--shadow);
    }
    .search-btn {
      display: grid;
      place-items: center;
      flex: none;
      width: 48px;
      height: 48px;
      border: 0;
      border-radius: 14px;
      background: var(--ink);
      color: var(--on-ink);
      cursor: pointer;
    }
    .search-btn app-icon {
      width: 20px;
      height: 20px;
    }

    .head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      margin: 1.6rem 0 0.75rem;
      scroll-margin-top: 1rem;
    }
    .head h2 {
      margin: 0;
      font-size: 1.15rem;
    }
    .head a,
    .head button {
      padding: 0;
      border: 0;
      background: none;
      color: var(--muted);
      font: inherit;
      font-size: 0.85rem;
      font-weight: 600;
      text-decoration: none;
      cursor: pointer;
    }

    /* Carrossel de serviços em destaque */
    .rail {
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: 236px;
      gap: 0.75rem;
      margin: 0 -1.1rem;
      padding: 0.25rem 1.1rem 0.85rem; /* respiro para a sombra não ser cortada */
      overflow-x: auto;
      scroll-snap-type: x mandatory;
      scroll-padding: 0 1.1rem;
      scrollbar-width: none;
    }
    .rail::-webkit-scrollbar {
      display: none;
    }
    /*
     * Card com recorte: o ícone fica num quadradinho próprio no canto superior esquerdo e o
     * card contorna ele (topo à direita do ícone + corpo por baixo, com curva para dentro).
     * O formato é feito por 3 peças da mesma cor; a sombra vem de drop-shadow no conjunto,
     * então tudo parece uma peça só.
     *   --tile: lado do quadradinho · --gap: respiro entre ele e o card · --r: raio dos cantos
     */
    .pop {
      --tile: 52px;
      --gap: 8px;
      --notch: calc(var(--tile) + var(--gap));
      --r: 18px;
      position: relative;
      isolation: isolate;
      display: grid;
      grid-template-columns: var(--notch) 1fr;
      row-gap: 0.75rem;
      padding-bottom: 0.75rem;
      color: var(--text);
      text-decoration: none;
      scroll-snap-align: start;
      filter: drop-shadow(0 1px 1px rgb(29 28 37 / 6%)) drop-shadow(0 6px 14px rgb(29 28 37 / 8%));
    }
    .pop-shape {
      position: absolute;
      inset: 0;
      z-index: -1;
    }
    .pop-shape i {
      position: absolute;
      background: var(--surface);
    }
    /* Faixa de cima, à direita do ícone (desce um pouco para emendar no corpo). */
    .pop-shape .top {
      top: 0;
      right: 0;
      left: var(--notch);
      height: calc(var(--notch) + var(--r));
      border-radius: var(--r) var(--r) 0 0;
    }
    /* Corpo, de lado a lado, abaixo do ícone. */
    .pop-shape .body {
      top: var(--notch);
      right: 0;
      bottom: 0;
      left: 0;
      border-radius: var(--r) 0 var(--r) var(--r);
    }
    /* Curva para dentro no encontro do topo com o corpo. */
    .pop-shape .curve {
      top: calc(var(--notch) - var(--r));
      left: calc(var(--notch) - var(--r));
      width: var(--r);
      height: var(--r);
      background: radial-gradient(circle at 0 0, transparent calc(var(--r) - 0.5px), var(--surface) var(--r));
    }
    .pop-tile {
      display: grid;
      place-items: center;
      width: var(--tile);
      height: var(--tile);
      border-radius: 16px;
      background: var(--surface);
      color: var(--ink);
    }
    .pop-tile app-icon {
      width: 24px;
      height: 24px;
    }
    .pop-tile.photo {
      overflow: hidden;
    }
    .pop-tile img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .pop-info {
      display: grid;
      align-content: start;
      gap: 0.1rem;
      min-width: 0;
      padding: 0.75rem 0.85rem 0;
    }
    .pop-name {
      display: -webkit-box;
      overflow: hidden;
      font-weight: 700;
      line-height: 1.25;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
    }
    .pop-sub {
      overflow: hidden;
      color: var(--muted);
      font-size: 0.75rem;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .pop-price {
      margin-top: 0.2rem;
      color: var(--accent-text);
      font-weight: 800;
    }
    .pop-btn {
      grid-column: 1 / -1;
      margin: 0 0.75rem;
      display: grid;
      place-items: center;
      min-height: 40px;
      border-radius: 12px;
      background: var(--accent);
      color: #fff;
      font-size: 0.9rem;
      font-weight: 700;
    }

    /* Oferta especial */
    /*
     * Foto de fundo (pessoa à direita). À esquerda, degradê em Ink por baixo do texto para
     * manter a leitura sobre o dourado claro da foto.
     */
    .offer {
      position: relative;
      display: flex;
      min-height: 176px;
      border-radius: 22px;
      background:
        linear-gradient(90deg, rgb(29 28 37 / 92%) 0%, rgb(29 28 37 / 72%) 38%, rgb(29 28 37 / 0%) 72%),
        url('/images/oferta-especial.jpg') 78% center / cover no-repeat,
        var(--ink);
    }
    /* ---- Animação de Ano Novo ---- */
    .party {
      position: absolute;
      inset: 0;
      overflow: hidden;
      border-radius: inherit;
      pointer-events: none;
    }
    .fireworks {
      position: absolute;
      inset: 0;
      pointer-events: none;
    }
    /* Estrela de 4 pontas que acende e apaga. */
    .spark {
      position: absolute;
      width: var(--s);
      height: var(--s);
      background: radial-gradient(circle, #fff 0 18%, rgb(255 255 255 / 0%) 60%);
      clip-path: polygon(50% 0, 60% 40%, 100% 50%, 60% 60%, 50% 100%, 40% 60%, 0 50%, 40% 40%);
      opacity: 0;
      animation: twinkle 3s ease-in-out infinite;
    }
    .spark:nth-child(4n) {
      background: radial-gradient(circle, var(--accent) 0 20%, rgb(245 19 142 / 0%) 62%);
    }
    /*
     * Fogos de artifício: raios saem do centro, se afastam e somem; depois uma pausa até o
     * próximo estouro. Cada fogo tem seu atraso (--delay) para não estourarem juntos.
     */
    .firework {
      position: absolute;
      width: 0;
      height: 0;
      --color: rgb(255 255 255 / 95%);
    }
    .firework.magenta {
      --color: var(--accent);
    }
    .firework i {
      position: absolute;
      left: -1px;
      top: 0;
      width: 2.5px;
      height: calc(var(--size) * 0.34);
      border-radius: 2px;
      background: linear-gradient(to top, var(--color), transparent);
      transform-origin: 50% 0;
      opacity: 0;
      animation: burst 3.2s cubic-bezier(0.15, 0.7, 0.3, 1) var(--delay) infinite;
    }
    /* Ponto brilhante no centro, no instante do estouro. */
    .firework::before {
      content: '';
      position: absolute;
      left: -3px;
      top: -3px;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--color);
      box-shadow: 0 0 10px var(--color);
      opacity: 0;
      animation: flash 3.2s ease-out var(--delay) infinite;
    }
    @keyframes twinkle {
      0%, 100% { opacity: 0; transform: scale(0.3) rotate(0deg); }
      45%, 55% { opacity: 1; transform: scale(1) rotate(45deg); }
    }
    @keyframes burst {
      0% { opacity: 0; transform: rotate(var(--a)) translateY(0) scaleY(0.2); }
      6% { opacity: 1; }
      40% { opacity: 0; transform: rotate(var(--a)) translateY(calc(var(--size) / 2)) scaleY(1); }
      100% { opacity: 0; transform: rotate(var(--a)) translateY(calc(var(--size) / 2)) scaleY(1); }
    }
    @keyframes flash {
      0% { opacity: 0; transform: scale(0.4); }
      4% { opacity: 1; transform: scale(1.3); }
      18%, 100% { opacity: 0; transform: scale(0.6); }
    }
    @media (prefers-reduced-motion: reduce) {
      .party,
      .fireworks {
        display: none;
      }
    }
    .offer-text {
      position: relative;
      z-index: 1;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: flex-start;
      gap: 0.5rem;
      padding: 1.35rem;
    }
    .eyebrow {
      color: var(--on-ink);
      font-size: 0.75rem;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      opacity: 0.7;
    }
    .offer-title {
      margin: 0 0 0.35rem;
      color: var(--on-ink);
      font-size: 1.7rem;
      line-height: 1.1;
    }
    /* Próximo horário */
    .upcoming {
      display: flex;
      align-items: center;
      gap: 0.85rem;
      padding: 0.75rem;
      color: var(--text);
      text-decoration: none;
      --thumb: 56px;
    }
    .up-body {
      display: grid;
      flex: 1;
      min-width: 0;
    }
    .up-name {
      overflow: hidden;
      font-weight: 700;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .up-when {
      display: grid;
      justify-items: end;
    }
    .up-time {
      color: var(--accent-text);
      font-weight: 800;
    }

  `,
})
export class Home {
  private catalog = inject(Catalog);
  private auth = inject(Auth);
  protected unverified = computed(() => this.auth.user()?.emailVerified === false);
  private router = inject(Router);
  protected money = formatMoney;
  protected duration = formatDuration;
  protected short = shortDate;
  protected icon = serviceIcon;

  protected services = signal<Service[] | null>(null);
  protected appointments = signal<Appointment[]>([]);
  protected salonName = signal('');
  protected q = '';

  /** Brilhos espalhados mais à direita (sobre a foto), com tempos variados. */
  protected sparkles = Array.from({ length: 14 }, (_, i) => ({
    x: 38 + ((i * 37) % 60),
    y: 6 + ((i * 53) % 86),
    size: 8 + ((i * 7) % 12),
    delay: (i * 0.43) % 3,
    dur: 2.4 + ((i * 0.37) % 1.8),
  }));
  /** Fogos no alto do bloco, estourando um de cada vez. */
  protected fireworks = [
    // Espaço escuro entre o texto e a foto (longe do rosto da modelo).
    { x: 45, y: 20, size: 76, delay: 0.3, magenta: false },
    { x: 54, y: 2, size: 52, delay: 1.5, magenta: true },
    { x: 40, y: 16, size: 40, delay: 2.6, magenta: false }, // branco: fica dentro (fora some no fundo claro)
    // Canto superior direito, estourando por cima da borda.
    { x: 96, y: 3, size: 50, delay: 2.1, magenta: true },
  ];
  /** Ângulos dos raios de cada fogo. */
  protected rays = Array.from({ length: 12 }, (_, i) => i * 30);

  protected firstName = computed(() => this.auth.user()?.name.split(' ')[0] ?? '');
  protected popular = computed(() => (this.services() ?? []).slice(0, 6));
  protected combos = computed(() => (this.services() ?? []).filter((s) => /combo/i.test(s.category ?? '')));
  protected comboFrom = computed(() => Math.min(...this.combos().map((s) => s.priceCents)));
  /** Notificações geradas a partir dos agendamentos. */
  protected notifications = computed(() => withoutDismissed(buildNotifications(this.appointments()), this.dismissed()));
  /** O que o usuário apagou (arrastando ou "Limpar tudo"), guardado neste aparelho. */
  private dismissed = signal(loadDismissed(this.auth.user()?.id ?? ''));
  protected notifOpen = signal(false);
  /** Até quando o usuário já viu (as mais novas que isso aparecem como não lidas). */
  private seenAt = signal(0);
  /** Marco usado DENTRO do painel aberto, para os pontos não sumirem enquanto ele lê. */
  private seenBeforeOpen = signal(0);
  protected unread = computed(() => this.notifications().filter((n) => Date.parse(n.at) > this.seenAt()).length);
  protected ago = (iso: string) => timeAgo(iso);

  protected isNew(n: AppNotification) {
    return Date.parse(n.at) > this.seenBeforeOpen();
  }

  protected openNotifications() {
    this.seenBeforeOpen.set(this.seenAt());
    const now = Date.now();
    const id = this.auth.user()?.id;
    if (id) markSeen(id, now);
    this.seenAt.set(now);
    this.notifOpen.set(true);
  }

  protected dismiss(n: AppNotification) {
    const id = this.auth.user()?.id;
    if (id) this.dismissed.set(dismissNotification(id, n.id));
  }

  protected clearAll() {
    const id = this.auth.user()?.id;
    if (id) this.dismissed.set(clearNotifications(id));
  }

  protected openNotification() {
    this.notifOpen.set(false);
    this.router.navigate(['/meus-horarios']);
  }

  protected next = computed(
    () =>
      this.appointments()
        .filter((a) => a.status === 'booked' && Date.parse(a.endsAt) > Date.now())
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0] ?? null,
  );

  constructor() {
    const userId = this.auth.user()?.id;
    if (userId) this.seenAt.set(lastSeen(userId));
    const toast = inject(Toast);
    this.catalog.services().then(
      (s) => this.services.set(s),
      (e) => {
        this.services.set([]);
        toast.error(errorMessage(e));
      },
    );
    this.catalog.settings().then((s) => this.salonName.set(s.salonName), () => {});
    inject(Api)
      .myAppointments()
      .then((list) => this.appointments.set(list), () => {});
  }

  protected search() {
    const q = this.q.trim();
    this.router.navigate(['/servicos'], { queryParams: q ? { q } : {} });
  }
}
