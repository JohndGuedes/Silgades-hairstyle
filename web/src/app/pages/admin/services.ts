import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, errorMessage } from '../../core/api';
import { formatDuration, formatMoney } from '../../core/format';
import { Service } from '../../core/models';
import { Toast } from '../../core/toast';
import { Thumb } from '../../ui/thumb';
import { Icon } from '../../ui/icon';

interface ServiceForm {
  id?: string;
  name: string;
  category: string;
  description: string;
  durationMin: number;
  price: string; // em reais, ex.: "90,00"
  active: boolean;
  imageUrl: string;
}

@Component({
  selector: 'app-services',
  imports: [FormsModule, Thumb, Icon],
  template: `
    <div class="page">
      <div class="page-head">
        <h1>Serviços</h1>
        @if (!form()) {
          <button class="btn sm" type="button" (click)="edit()">+ Novo</button>
        }
      </div>

      @if (form(); as f) {
        <form class="card stack" (ngSubmit)="save(f)" #ngf="ngForm">
          <h2>{{ f.id ? 'Editar serviço' : 'Novo serviço' }}</h2>
          <label class="field">
            <span>Nome</span>
            <input name="name" required minlength="2" [(ngModel)]="f.name" />
          </label>
          <label class="field">
            <span>Categoria <span class="muted small">(agrupa na lista, ex.: Progressivas)</span></span>
            <input name="category" maxlength="40" [attr.list]="'service-categories'" [(ngModel)]="f.category" />
            <datalist id="service-categories">
              @for (c of categories(); track c) { <option [value]="c"></option> }
            </datalist>
          </label>
          <label class="field">
            <span>Descrição <span class="muted small">(aparece em "Sobre este serviço")</span></span>
            <textarea name="description" rows="4" maxlength="800" [(ngModel)]="f.description"></textarea>
          </label>
          <div class="grid-2">
            <label class="field">
              <span>Duração (min)</span>
              <input name="duration" type="number" inputmode="numeric" min="5" max="600" step="5" required
                [(ngModel)]="f.durationMin" />
            </label>
            <label class="field">
              <span>Preço (R$)</span>
              <input name="price" inputmode="decimal" placeholder="0,00" required [(ngModel)]="f.price" />
            </label>
          </div>
          <label class="field">
            <span>Foto (URL) <span class="muted small">(opcional)</span></span>
            <input name="imageUrl" type="url" inputmode="url" placeholder="https://…" [(ngModel)]="f.imageUrl" />
          </label>
          @if (f.imageUrl) {
            <app-thumb style="--thumb: 96px" [name]="f.name || 'Serviço'" [imageUrl]="f.imageUrl" />
          }
          <label class="check">
            <input type="checkbox" name="active" [(ngModel)]="f.active" />
            Visível para clientes
          </label>
          <div class="row">
            <button class="btn ghost" type="button" (click)="form.set(null)">Cancelar</button>
            <span class="spacer"></span>
            <button class="btn" type="submit" [disabled]="saving() || ngf.invalid">Salvar</button>
          </div>
        </form>
      }

      @if (items() === null) {
        <div class="spinner"></div>
      } @else {
        <div class="stack" style="margin-top: 1rem">
          @for (s of items(); track s.id) {
            <div class="option" [class.off]="!s.active">
              <app-thumb [name]="s.name" [imageUrl]="s.imageUrl" />
              <div class="grow" (click)="edit(s)">
                <div class="title">{{ s.name }}</div>
                <div class="muted small">
                  {{ duration(s.durationMin) }} · {{ money(s.priceCents) }}
                  @if (!s.active) { · <em>oculto</em> }
                </div>
              </div>
              <button class="btn ghost sm" type="button" (click)="edit(s)">Editar</button>
              <button class="icon-btn" type="button" aria-label="Excluir" (click)="remove(s)"><app-icon name="trash" /></button>
            </div>
          } @empty {
            <p class="card empty">Cadastre o primeiro serviço do salão.</p>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .option {
      cursor: default;
    }
    .option .grow {
      cursor: pointer;
    }
    .option.off {
      opacity: 0.6;
    }
  `,
})
export class Services {
  private api = inject(Api);
  private toast = inject(Toast);
  protected money = formatMoney;
  protected duration = formatDuration;
  protected items = signal<Service[] | null>(null);
  protected form = signal<ServiceForm | null>(null);
  /** Categorias já usadas, sugeridas ao digitar (evita "Progressiva" e "Progressivas"). */
  protected categories = computed(() => [
    ...new Set((this.items() ?? []).map((s) => s.category?.trim()).filter((c): c is string => !!c)),
  ]);
  protected saving = signal(false);

  constructor() {
    this.load();
  }

  private async load() {
    try {
      this.items.set(await this.api.adminServices());
    } catch (e) {
      this.items.set([]);
      this.toast.error(errorMessage(e));
    }
  }

  protected edit(s?: Service) {
    this.form.set(
      s
        ? {
            id: s.id,
            name: s.name,
            category: s.category ?? '',
            description: s.description ?? '',
            durationMin: s.durationMin,
            price: (s.priceCents / 100).toFixed(2).replace('.', ','),
            active: s.active,
            imageUrl: s.imageUrl ?? '',
          }
        : { name: '', category: '', description: '', durationMin: 30, price: '', active: true, imageUrl: '' },
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  protected async save(f: ServiceForm) {
    // Aceita "90", "90,50", "90.50" e "1.250,00".
    const raw = String(f.price).trim();
    const normalized = raw.includes(',') ? raw.replace(/\./g, '').replace(',', '.') : raw;
    const priceCents = Math.round(Number(normalized) * 100);
    if (!Number.isFinite(priceCents) || priceCents < 0) {
      this.toast.error('Preço inválido');
      return;
    }
    this.saving.set(true);
    try {
      await this.api.saveService({
        id: f.id,
        name: f.name,
        category: f.category.trim() || null,
        description: f.description.trim() || null,
        durationMin: Number(f.durationMin),
        priceCents,
        active: f.active,
        imageUrl: f.imageUrl.trim() || null,
      });
      this.toast.ok('Serviço salvo');
      this.form.set(null);
      await this.load();
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }

  protected async remove(s: Service) {
    if (!confirm(`Excluir "${s.name}"? Se já houver agendamentos, ele será apenas ocultado.`)) return;
    try {
      await this.api.deleteService(s.id);
      await this.load();
    } catch (e) {
      this.toast.error(errorMessage(e));
    }
  }
}
