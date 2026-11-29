import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../../core/api';
import { initials } from '../../core/format';
import { Professional } from '../../core/models';
import { Toast } from '../../core/toast';

@Component({
  selector: 'app-professionals',
  imports: [RouterLink],
  template: `
    <div class="page">
      <div class="page-head">
        <h1>Equipe</h1>
        <a class="btn sm" routerLink="/admin/equipe/novo">+ Novo</a>
      </div>
      <p class="muted small">Toque em um profissional para editar serviços, jornada de trabalho e folgas.</p>

      @if (items() === null) {
        <div class="spinner"></div>
      } @else {
        <div class="stack">
          @for (p of items(); track p.id) {
            <a class="option" [routerLink]="['/admin/equipe', p.id]" [style.opacity]="p.active ? 1 : 0.6">
              <span class="avatar">
                @if (p.imageUrl) { <img [src]="p.imageUrl" [alt]="p.name" /> } @else { {{ initials(p.name) }} }
              </span>
              <div class="grow">
                <div class="title">{{ p.name }}</div>
                <div class="muted small">
                  {{ p.serviceIds?.length ?? 0 }} serviço(s)
                  @if (!p.active) { · <em>inativo</em> }
                </div>
              </div>
              <span class="muted">›</span>
            </a>
          } @empty {
            <p class="card empty">Cadastre o primeiro profissional.</p>
          }
        </div>
      }
    </div>
  `,
  styles: `
    a.option {
      text-decoration: none;
    }
  `,
})
export class Professionals {
  private api = inject(Api);
  protected initials = initials;
  protected items = signal<Professional[] | null>(null);

  constructor() {
    const toast = inject(Toast);
    this.api.adminProfessionals().then(
      (p) => this.items.set(p),
      (e) => {
        this.items.set([]);
        toast.error(errorMessage(e));
      },
    );
  }
}
