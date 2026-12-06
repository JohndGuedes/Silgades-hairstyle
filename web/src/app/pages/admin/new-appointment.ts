import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, errorMessage } from '../../core/api';
import { formatDuration, formatMoney, formatPhone, longDate, todayStr } from '../../core/format';
import { maskPhone, phoneDigits } from '../../core/validation';
import { Appointment, Professional, Service, Slot, User } from '../../core/models';
import { Toast } from '../../core/toast';
import { Icon } from '../../ui/icon';
import { Thumb } from '../../ui/thumb';
import { Calendar } from '../../ui/calendar';

/**
 * Admin marca um horário para uma cliente, em etapas: cliente → serviço → dia e horário → confirmar.
 * Começa no dia aberto na agenda (e na profissional do filtro, se houver).
 */
@Component({
  selector: 'app-new-appointment',
  imports: [FormsModule, Icon, Thumb, Calendar],
  template: `
    <header class="top">
      <h2>Novo agendamento</h2>
      <!-- Etapas: as já feitas ficam marcadas e dá para voltar tocando nelas. -->
      <ol class="steps" aria-label="Etapas">
        @for (label of stepLabels; track $index; let i = $index) {
          <li [class.done]="i < step()" [class.on]="i === step()" [attr.aria-current]="i === step() ? 'step' : null">
            <button type="button" [disabled]="i >= step()" (click)="goTo(i)" [attr.aria-label]="'Etapa ' + (i + 1) + ': ' + label">
              <span class="dot">
                @if (i < step()) {
                  <app-icon name="check" />
                } @else {
                  {{ i + 1 }}
                }
              </span>
              <span class="step-label">{{ label }}</span>
            </button>
          </li>
        }
      </ol>
    </header>

    <div class="body">
      @switch (step()) {
        @case (0) {
          <section class="step" [class.back]="back()">
            <p class="label">Busque a cliente ou cadastre uma nova</p>
            @if (client(); as c) {
              <div class="picked">
                <span class="avatar" aria-hidden="true">{{ c.name.charAt(0) }}</span>
                <span class="picked-body">
                  <strong>{{ c.name }}</strong>
                  <span class="muted small">{{ phoneLabel(c.phone) || c.email }}</span>
                </span>
                <button type="button" class="link" (click)="client.set(null)">Trocar</button>
              </div>
            } @else if (adding()) {
              <!-- Cadastro rápido: cliente que ainda não tem conta no app -->
              <div class="new-client">
                <label class="field">
                  <span>Nome</span>
                  <input autocomplete="off" [(ngModel)]="newName" (ngModelChange)="newError.set('')" placeholder="Nome da cliente" />
                </label>
                <label class="field">
                  <span>WhatsApp</span>
                  <input #phoneInput type="tel" inputmode="tel" autocomplete="off" placeholder="(11) 99999-9999"
                    [ngModel]="newPhone" (ngModelChange)="setPhone($event, phoneInput)" />
                </label>
                <label class="field">
                  <span>E-mail <span class="muted">(opcional)</span></span>
                  <input type="email" inputmode="email" autocomplete="off" [(ngModel)]="newEmail" (ngModelChange)="newError.set('')" />
                </label>
                @if (newError()) {
                  <p class="form-error" role="alert">{{ newError() }}</p>
                }
                <div class="new-actions">
                  <button type="button" class="btn ghost sm" (click)="adding.set(false)">Cancelar</button>
                  <button type="button" class="btn sm" [disabled]="creating()" (click)="createClient()">
                    {{ creating() ? 'Salvando…' : 'Salvar cliente' }}
                  </button>
                </div>
              </div>
            } @else {
              <div class="find">
                <div class="search">
                  <app-icon name="search" />
                  <input type="search" placeholder="Buscar por nome, e-mail ou WhatsApp" autocomplete="off"
                    [ngModel]="query()" (ngModelChange)="search($event)" aria-label="Buscar cliente" />
                </div>
                @if (notFound()) {
                  <button type="button" class="btn sm" (click)="startAdding()">
                    <app-icon name="plus" /> Inserir
                  </button>
                }
              </div>
              @if (results().length) {
                <div class="results">
                  @for (u of results(); track u.id) {
                    <button type="button" class="result" (click)="client.set(u)">
                      <span class="avatar" aria-hidden="true">{{ u.name.charAt(0) }}</span>
                      <span class="picked-body">
                        <strong>{{ u.name }}</strong>
                        <span class="muted small">{{ phoneLabel(u.phone) || u.email }}</span>
                      </span>
                    </button>
                  }
                </div>
              } @else if (notFound()) {
                <p class="muted small hint">Nenhuma cliente encontrada. Toque em Inserir para cadastrar.</p>
              }
            }
          </section>
        }
        @case (1) {
          <section class="step" [class.back]="back()">
            <p class="label">Escolha o serviço</p>
            <div class="services">
              @for (s of services(); track s.id) {
                <button type="button" class="service" [class.on]="service()?.id === s.id"
                  [attr.aria-pressed]="service()?.id === s.id" (click)="pickService(s)">
                  <app-thumb [name]="s.name" [imageUrl]="s.imageUrl" />
                  <span class="picked-body">
                    <strong>{{ s.name }}</strong>
                    <span class="muted small">{{ duration(s.durationMin) }} · {{ money(s.priceCents) }}</span>
                  </span>
                </button>
              }
            </div>

            <!-- Profissional (só quando há escolha) -->
            @if (service() && pros().length > 1) {
              <p class="label">Profissional</p>
              <div class="pills">
                @for (p of pros(); track p.id) {
                  <button type="button" class="pill" [class.on]="proId() === p.id" (click)="pickPro(p.id)">{{ p.name }}</button>
                }
              </div>
            }
          </section>
        }
        @case (2) {
          <section class="step" [class.back]="back()">
            <p class="label">Escolha o dia e o horário</p>
            <app-calendar [selected]="day()" [today]="today" [min]="today" [square]="true" [fill]="occupancy()"
              (select)="pickDay($event)" (monthChange)="loadMonth($event)" />
            <p class="label cap">{{ long(day()) }}</p>
            @if (slots() === null) {
              <div class="spinner"></div>
            } @else if (!slots()!.length) {
              <p class="muted small">Sem horário livre para esse serviço neste dia.</p>
            } @else {
              <div class="times">
                @for (s of slots(); track s.startsAt) {
                  <button type="button" class="time" [class.selected]="slot()?.startsAt === s.startsAt"
                    [attr.aria-pressed]="slot()?.startsAt === s.startsAt" (click)="slot.set(s)">
                    {{ s.time }}
                  </button>
                }
              </div>
            }
          </section>
        }
        @case (3) {
          <section class="step" [class.back]="back()">
            <p class="label">Confira e confirme</p>
            <dl class="summary">
              <div><dt><app-icon name="user" /> Cliente</dt><dd>{{ client()?.name }}</dd></div>
              <div><dt><app-icon name="scissors" /> Serviço</dt><dd>{{ service()?.name }}</dd></div>
              @if (pros().length > 1) {
                <div><dt><app-icon name="users" /> Profissional</dt><dd>{{ proName() }}</dd></div>
              }
              <div><dt><app-icon name="calendar" /> Dia</dt><dd class="cap">{{ long(day()) }}</dd></div>
              <div><dt><app-icon name="clock" /> Horário</dt><dd>{{ slot()?.time }} · {{ duration(service()?.durationMin ?? 0) }}</dd></div>
              <div><dt>Valor</dt><dd>{{ money(service()?.priceCents ?? 0) }}</dd></div>
            </dl>
            <label class="field notes">
              <span>Observação <span class="muted">(opcional)</span></span>
              <textarea rows="2" maxlength="500" [(ngModel)]="notes" placeholder="Ex.: cliente pediu para chegar 10 min antes"></textarea>
            </label>
          </section>
        }
      }
    </div>

    <footer class="foot">
      <button type="button" class="btn ghost" (click)="prev()">Voltar</button>
      @if (step() < 3) {
        <button type="button" class="btn accent" [disabled]="!canNext()" (click)="next()">Próximo</button>
      } @else {
        <button type="button" class="btn accent" [disabled]="!ready() || saving()" (click)="save()">
          {{ saving() ? 'Agendando…' : 'Agendar' }}
        </button>
      }
    </footer>
  `,
  styles: `
    /* Ocupa o painel inteiro: etapas em cima, conteúdo rolando no meio, botões fixos embaixo. */
    :host {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-height: 0;
    }
    .top {
      flex: none;
      padding-bottom: 0.4rem;
    }
    .top h2 {
      margin: 0 0 0.9rem;
    }
    .steps {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .steps li {
      position: relative;
    }
    /* Linha que liga uma etapa à próxima; fica Ink quando a etapa já foi feita. */
    .steps li + li::before {
      content: '';
      position: absolute;
      top: 13px;
      right: calc(50% + 17px);
      left: calc(-50% + 17px);
      height: 2px;
      border-radius: 2px;
      background: var(--sand);
      transition: background 0.3s ease;
    }
    .steps li.done + li::before {
      background: var(--ink);
    }
    .steps button {
      display: grid;
      justify-items: center;
      gap: 0.3rem;
      width: 100%;
      padding: 0;
      border: 0;
      background: none;
      color: var(--muted);
      font: inherit;
      cursor: pointer;
    }
    .steps button:disabled {
      cursor: default;
    }
    .dot {
      display: grid;
      place-items: center;
      width: 28px;
      height: 28px;
      border: 1.5px solid var(--sand);
      border-radius: 50%;
      background: var(--surface);
      font-size: 0.8rem;
      font-weight: 700;
      transition: background 0.3s ease, border-color 0.3s ease, color 0.3s ease;
    }
    .dot app-icon {
      width: 14px;
      height: 14px;
    }
    .step-label {
      font-size: 0.72rem;
      font-weight: 600;
    }
    .steps li.done .dot {
      border-color: var(--ink);
      background: var(--ink);
      color: var(--on-ink);
    }
    .steps li.done button {
      color: var(--text);
    }
    /* Etapa atual: o ponto Magenta é o indicador de progresso. */
    .steps li.on .dot {
      border-color: var(--accent);
      background: var(--accent);
      color: #fff;
    }
    .steps li.on .step-label {
      color: var(--text);
      font-weight: 700;
    }
    .body {
      flex: 1;
      min-height: 0;
      margin: 0 -1.1rem;
      padding: 0 1.1rem 1rem;
      overflow-x: hidden;
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    /* A etapa nova entra deslizando do lado para onde se andou. */
    .step {
      animation: step-in 0.28s cubic-bezier(0.2, 0.9, 0.25, 1);
    }
    .step.back {
      animation-name: step-back;
    }
    @keyframes step-in {
      from {
        opacity: 0;
        transform: translateX(24px);
      }
    }
    @keyframes step-back {
      from {
        opacity: 0;
        transform: translateX(-24px);
      }
    }
    .foot {
      flex: none;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0.6rem;
      margin: 0 -1.1rem;
      padding: 0.75rem 1.1rem calc(var(--safe-bottom) + 0.9rem);
      border-top: 1px solid var(--border);
      background: var(--bg);
    }
    /* Voltar / Próximo: retângulos de cantos levemente arredondados (combinam com os horários). */
    .foot .btn {
      min-height: 46px;
      border-radius: 12px;
    }
    .summary {
      display: grid;
      margin: 0;
      border: 1px solid var(--border);
      border-radius: 14px;
      background: var(--surface);
    }
    .summary > div {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 1rem;
      padding: 0.7rem 0.85rem;
    }
    .summary > div + div {
      border-top: 1px solid var(--border);
    }
    .summary dt {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      flex: none;
      color: var(--muted);
      font-size: 0.85rem;
    }
    .summary dt app-icon {
      width: 15px;
      height: 15px;
    }
    .summary dd {
      margin: 0;
      min-width: 0;
      font-weight: 700;
      text-align: right;
    }
    app-calendar {
      display: block;
    }
    /* Horários compactos: retângulos pequenos, 4 por linha. */
    .times {
      grid-template-columns: repeat(4, 1fr);
      gap: 0.4rem;
    }
    .time {
      min-height: 34px;
      border-radius: 9px;
      font-size: 0.85rem;
      font-weight: 600;
    }
    @media (prefers-reduced-motion: reduce) {
      .step {
        animation: none;
      }
    }
    .cap::first-letter {
      text-transform: uppercase;
    }
    .label {
      margin: 1.1rem 0 0.5rem;
      font-size: 0.8rem;
      font-weight: 700;
    }
    .find {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .find .search {
      flex: 1;
      min-width: 0;
    }
    .find > .btn {
      flex: none;
      min-height: 48px;
    }
    .hint {
      margin: 0.5rem 0 0;
    }
    .new-client {
      display: grid;
      gap: 0.75rem;
      padding: 0.9rem;
      border: 1px solid var(--border);
      border-radius: 14px;
      background: var(--surface);
    }
    .new-client input {
      background: var(--bg);
    }
    .new-actions {
      display: flex;
      justify-content: flex-end;
      gap: 0.5rem;
    }
    .form-error {
      margin: 0;
      color: var(--danger);
      font-size: 0.875rem;
    }
    .results {
      display: grid;
      margin-top: 0.4rem;
      border: 1px solid var(--border);
      border-radius: 14px;
      background: var(--surface);
      overflow: hidden;
    }
    .result,
    .picked,
    .service {
      display: flex;
      align-items: center;
      gap: 0.7rem;
      width: 100%;
      padding: 0.6rem 0.75rem;
      border: 0;
      background: transparent;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    .result + .result {
      border-top: 1px solid var(--border);
    }
    .picked {
      border: 1px solid var(--border);
      border-radius: 14px;
      background: var(--surface);
      cursor: default;
    }
    .picked-body {
      display: grid;
      flex: 1;
      min-width: 0;
      line-height: 1.3;
    }
    .picked-body strong,
    .picked-body span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .avatar {
      display: grid;
      place-items: center;
      flex: none;
      width: 36px;
      height: 36px;
      border-radius: 50%;
      background: var(--soft);
      font-weight: 700;
    }
    .link {
      border: 0;
      background: none;
      color: var(--accent-text);
      font: inherit;
      font-weight: 700;
      cursor: pointer;
    }
    .services {
      display: grid;
      gap: 0.45rem;
    }
    .service {
      border: 1.5px solid var(--border);
      border-radius: 14px;
      background: var(--surface);
      --thumb: 40px;
    }
    .service.on {
      border-color: var(--ink);
    }
    .pills {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem;
    }
    .pill {
      padding: 0.4rem 0.9rem;
      border: 1.5px solid var(--border);
      border-radius: 999px;
      background: var(--surface);
      color: inherit;
      font: inherit;
      font-size: 0.875rem;
      cursor: pointer;
    }
    .pill.on {
      background: var(--ink);
      border-color: var(--ink);
      color: var(--on-ink);
    }
    .notes {
      margin: 1.1rem 0 1rem;
    }
    textarea {
      resize: none;
    }
  `,
})
export class NewAppointment implements OnInit {
  private api = inject(Api);
  private toast = inject(Toast);

  /** Dia em que a agenda estava: o dia inicial da etapa de horário. */
  readonly date = input.required<string>();
  readonly professionalId = input<string | null>(null);
  readonly created = output<Appointment>();
  /** "Voltar" na primeira etapa: fecha o painel. */
  readonly cancel = output<void>();

  protected readonly stepLabels = ['Cliente', 'Serviço', 'Horário', 'Confirmar'];
  protected step = signal(0);
  /** Última troca de etapa foi para trás (a etapa entra pelo outro lado). */
  protected back = signal(false);
  protected today = todayStr();
  protected day = signal(todayStr());
  /** Por dia, quanto da jornada da profissional já está reservado (0 a 1): a borda do calendário. */
  protected occupancy = signal<Map<string, number>>(new Map());
  private month?: { from: string; to: string };

  protected long = longDate;
  protected money = formatMoney;
  protected duration = formatDuration;
  protected phoneLabel = formatPhone;

  protected query = signal('');
  protected results = signal<User[]>([]);
  protected searching = signal(false);
  protected client = signal<User | null>(null);
  protected services = signal<Service[]>([]);
  protected service = signal<Service | null>(null);
  protected pros = signal<Professional[]>([]);
  protected proId = signal<string | null>(null);
  protected slots = signal<Slot[] | null>(null);
  protected slot = signal<Slot | null>(null);
  protected notes = '';
  protected saving = signal(false);

  protected adding = signal(false);
  protected creating = signal(false);
  protected newError = signal('');
  protected newName = '';
  protected newPhone = '';
  protected newEmail = '';
  /** Pesquisou e não achou ninguém: mostra o "Inserir". */
  protected notFound = computed(() => this.query().trim().length >= 2 && !this.searching() && !this.results().length);

  protected ready = computed(() => !!this.client() && !!this.service() && !!this.proId() && !!this.slot());
  protected proName = computed(() => this.pros().find((p) => p.id === this.proId())?.name ?? '');
  /** O que cada etapa precisa para liberar o "Próximo". */
  protected canNext = computed(() => {
    switch (this.step()) {
      case 0:
        return !!this.client();
      case 1:
        return !!this.service() && !!this.proId();
      case 2:
        return !!this.slot();
      default:
        return this.ready();
    }
  });

  private searchTimer?: ReturnType<typeof setTimeout>;

  ngOnInit() {
    this.day.set(this.date() < this.today ? this.today : this.date());
    this.api.services().then((list) => this.services.set(list.filter((s) => s.active !== false)), (e) => this.toast.error(errorMessage(e)));
  }

  protected next() {
    if (!this.canNext() || this.step() >= 3) return;
    this.back.set(false);
    this.step.update((s) => s + 1);
    // Chegou no horário: carrega os horários livres do dia escolhido e a ocupação do mês.
    if (this.step() === 2) {
      if (this.slots() === null) this.loadSlots();
      this.reloadMonth();
    }
  }

  /** Recarrega a ocupação do mês exibido (ou do mês do dia escolhido, se o calendário ainda não avisou). */
  private reloadMonth() {
    const d = this.day();
    const last = new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)), 0).getDate();
    this.loadMonth(this.month ?? { from: `${d.slice(0, 8)}01`, to: `${d.slice(0, 8)}${String(last).padStart(2, '0')}` });
  }

  protected async loadMonth(range: { from: string; to: string }) {
    this.month = range;
    const pro = this.proId();
    try {
      const list = await this.api.occupancy(range.from, range.to, pro ?? undefined);
      // Trocou de mês ou de profissional enquanto carregava: ignora a resposta antiga.
      if (this.month !== range || this.proId() !== pro) return;
      this.occupancy.set(
        new Map(list.filter((d) => d.capacityMin > 0).map((d) => [d.date, d.bookedMin / d.capacityMin] as const)),
      );
    } catch {
      /* a borda é só um extra */
    }
  }

  protected prev() {
    if (this.step() === 0) return this.cancel.emit();
    this.goTo(this.step() - 1);
  }

  /** Volta para uma etapa já feita (tocando nela ou no "Voltar"). */
  protected goTo(i: number) {
    if (i >= this.step()) return;
    this.back.set(true);
    this.step.set(i);
  }

  protected pickDay(d: string) {
    this.day.set(d);
    this.loadSlots();
  }

  protected search(q: string) {
    this.query.set(q);
    clearTimeout(this.searchTimer);
    if (q.trim().length < 2) {
      this.results.set([]);
      return;
    }
    this.searching.set(true);
    this.searchTimer = setTimeout(async () => {
      try {
        const list = await this.api.users(q.trim());
        if (this.query() === q) this.results.set(list.slice(0, 6));
      } catch (e) {
        this.toast.error(errorMessage(e));
      } finally {
        this.searching.set(false);
      }
    }, 250);
  }

  /** Abre o cadastro já com o que foi digitado na busca (nome, WhatsApp ou e-mail). */
  protected startAdding() {
    const q = this.query().trim();
    const digits = phoneDigits(q);
    this.newName = '';
    this.newPhone = '';
    this.newEmail = '';
    if (q.includes('@')) this.newEmail = q;
    else if (digits && !/\p{L}/u.test(q)) this.newPhone = maskPhone(q);
    else this.newName = q;
    this.newError.set('');
    this.adding.set(true);
  }

  protected setPhone(v: string, el: HTMLInputElement) {
    this.newError.set('');
    this.newPhone = maskPhone(v);
    if (el.value !== this.newPhone) el.value = this.newPhone;
  }

  protected async createClient() {
    const name = this.newName.trim();
    const phone = this.newPhone.trim();
    const email = this.newEmail.trim();
    if (name.length < 2) return this.newError.set('Informe o nome da cliente.');
    if (!phone && !email) return this.newError.set('Informe o WhatsApp (ou o e-mail) da cliente.');
    this.creating.set(true);
    try {
      const user = await this.api.createClient({ name, phone: phone || undefined, email: email || undefined });
      this.client.set(user);
      this.adding.set(false);
      this.query.set('');
      this.results.set([]);
      this.toast.ok(`Cliente cadastrada: ${user.name}`);
    } catch (e) {
      this.newError.set(errorMessage(e));
    } finally {
      this.creating.set(false);
    }
  }

  protected async pickService(s: Service) {
    if (this.service()?.id === s.id) return;
    this.service.set(s);
    this.slot.set(null);
    this.slots.set(null);
    this.pros.set([]);
    this.proId.set(null);
    try {
      const pros = await this.api.professionals(s.id);
      if (this.service()?.id !== s.id) return;
      this.pros.set(pros);
      // Começa na profissional do filtro da agenda, se ela faz o serviço.
      const keep = pros.find((p) => p.id === this.professionalId());
      this.pickPro((keep ?? pros[0])?.id ?? null);
    } catch (e) {
      this.toast.error(errorMessage(e));
    }
  }

  protected pickPro(id: string | null) {
    if (id === this.proId()) return;
    this.proId.set(id);
    // Os horários dependem do serviço e da profissional: carrega de novo na etapa de horário.
    this.slot.set(null);
    this.slots.set(null);
  }

  /** Horários livres do dia escolhido para o serviço e a profissional. */
  private async loadSlots() {
    const id = this.proId();
    const svc = this.service();
    const day = this.day();
    this.slot.set(null);
    if (!id || !svc) {
      this.slots.set([]);
      return;
    }
    this.slots.set(null);
    try {
      const list = await this.api.adminAvailability(id, svc.id, day);
      if (this.proId() !== id || this.service()?.id !== svc.id || this.day() !== day) return;
      this.slots.set(list);
    } catch (e) {
      this.slots.set([]);
      this.toast.error(errorMessage(e));
    }
  }

  protected async save() {
    if (!this.ready()) return;
    this.saving.set(true);
    try {
      const appt = await this.api.adminBook({
        clientId: this.client()!.id,
        professionalId: this.proId()!,
        serviceId: this.service()!.id,
        startsAt: this.slot()!.startsAt,
        notes: this.notes.trim() || undefined,
      });
      this.toast.ok(`Agendado: ${appt.client.name} às ${appt.time}`);
      this.created.emit(appt);
    } catch (e) {
      this.toast.error(errorMessage(e));
      // O horário pode ter sido ocupado nesse meio tempo: volta para a escolha de horário atualizada.
      this.back.set(true);
      this.step.set(2);
      this.loadSlots();
    } finally {
      this.saving.set(false);
    }
  }
}
