import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, errorMessage } from '../../core/api';
import { formatDuration, formatMoney, formatPhone, longDate } from '../../core/format';
import { maskPhone, phoneDigits } from '../../core/validation';
import { Appointment, Professional, Service, Slot, User } from '../../core/models';
import { Toast } from '../../core/toast';
import { Icon } from '../../ui/icon';
import { Thumb } from '../../ui/thumb';

/**
 * Admin marca um horário manualmente para uma cliente, no dia já escolhido na agenda.
 * Vem com o horário (e o profissional) do card vazio tocado pré-selecionados.
 */
@Component({
  selector: 'app-new-appointment',
  imports: [FormsModule, Icon, Thumb],
  template: `
    <div class="head">
      <h2>Novo agendamento</h2>
      <span class="muted cap">{{ long(date()) }}</span>
    </div>

    <!-- Cliente -->
    <p class="label">Cliente</p>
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

    <!-- Serviço -->
    <p class="label">Serviço</p>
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

    <!-- Horário -->
    @if (service()) {
      <p class="label">Horário</p>
      @if (slots() === null) {
        <div class="spinner"></div>
      } @else if (!slots()!.length) {
        <p class="muted small">Sem horário livre para esse serviço neste dia.</p>
      } @else {
        @if (wantedMissing()) {
          <p class="muted small">O horário das {{ wantedTime() }} não comporta esse serviço. Escolha outro.</p>
        }
        <div class="times">
          @for (s of slots(); track s.startsAt) {
            <button type="button" class="time" [class.selected]="slot()?.startsAt === s.startsAt"
              [attr.aria-pressed]="slot()?.startsAt === s.startsAt" (click)="slot.set(s)">
              {{ s.time }}
            </button>
          }
        </div>
      }
    }

    <label class="field notes">
      <span>Observação <span class="muted">(opcional)</span></span>
      <textarea rows="2" maxlength="500" [(ngModel)]="notes" placeholder="Ex.: cliente pediu para chegar 10 min antes"></textarea>
    </label>

    <button type="button" class="btn accent block" [disabled]="!ready() || saving()" (click)="save()">
      {{ saving() ? 'Agendando…' : 'Agendar' }}
    </button>
  `,
  styles: `
    :host {
      display: block;
      padding-bottom: 0.5rem;
    }
    .head {
      display: grid;
      margin-bottom: 0.5rem;
    }
    .head h2 {
      margin: 0;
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
      max-height: 15.5rem;
      overflow-y: auto;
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

  readonly date = input.required<string>();
  /** Horário do card vazio tocado (ISO). */
  readonly startsAt = input<string | null>(null);
  readonly professionalId = input<string | null>(null);
  readonly created = output<Appointment>();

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
  protected wantedTime = computed(() => {
    const s = this.startsAt();
    return s ? new Date(s).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
  });
  /** O horário tocado não está entre os possíveis para o serviço escolhido. */
  protected wantedMissing = computed(() => {
    const s = this.startsAt();
    const list = this.slots();
    return !!s && !!list && list.length > 0 && !list.some((x) => Date.parse(x.startsAt) === Date.parse(s));
  });

  private searchTimer?: ReturnType<typeof setTimeout>;

  ngOnInit() {
    this.api.services().then((list) => this.services.set(list.filter((s) => s.active !== false)), (e) => this.toast.error(errorMessage(e)));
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
    this.service.set(s);
    this.slot.set(null);
    this.slots.set(null);
    try {
      const pros = await this.api.professionals(s.id);
      this.pros.set(pros);
      // Mantém o profissional do card tocado, se ele faz o serviço.
      const keep = pros.find((p) => p.id === (this.proId() ?? this.professionalId()));
      this.pickPro((keep ?? pros[0])?.id ?? null);
    } catch (e) {
      this.toast.error(errorMessage(e));
    }
  }

  protected async pickPro(id: string | null) {
    this.proId.set(id);
    this.slot.set(null);
    const svc = this.service();
    if (!id || !svc) {
      this.slots.set([]);
      return;
    }
    this.slots.set(null);
    try {
      const list = await this.api.adminAvailability(id, svc.id, this.date());
      if (this.proId() !== id || this.service()?.id !== svc.id) return;
      this.slots.set(list);
      const wanted = this.startsAt();
      this.slot.set(list.find((x) => wanted && Date.parse(x.startsAt) === Date.parse(wanted)) ?? null);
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
      // O horário pode ter sido ocupado nesse meio tempo: atualiza a lista.
      this.pickPro(this.proId());
    } finally {
      this.saving.set(false);
    }
  }
}
