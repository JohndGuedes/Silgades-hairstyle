import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Catalog } from '../core/catalog';
import { Icon } from '../ui/icon';
import { Logo } from '../ui/logo';

@Component({
  selector: 'app-welcome',
  imports: [RouterLink, Logo, Icon],
  template: `
    <div class="hero">
      <div class="glow"></div>
      <div class="brand">
        <app-logo class="logo" />
        <h1 class="display">{{ name() }}</h1>
        <p>Beleza e cuidado,<br />no seu tempo.</p>
      </div>
    </div>

    <div class="actions">
      <a class="btn block" routerLink="/cadastro">Começar <app-icon name="arrow-right" /></a>
      <a class="btn ghost block" routerLink="/entrar">Já tenho conta</a>
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      min-height: 100dvh;
      max-width: 560px;
      margin: 0 auto;
      padding: calc(env(safe-area-inset-top, 0px) + 1rem) 1.25rem calc(env(safe-area-inset-bottom, 0px) + 1.5rem);
    }
    .hero {
      position: relative;
      flex: 1;
      display: grid;
      place-items: center;
      overflow: hidden;
      border-radius: 28px;
      background: linear-gradient(170deg, #efdcd2 0%, #e6c7b8 55%, #d9b3a1 100%);
    }
    .glow {
      position: absolute;
      inset: -20% -30% auto auto;
      width: 80%;
      aspect-ratio: 1;
      border-radius: 50%;
      background: radial-gradient(circle, rgb(255 255 255 / 55%), transparent 65%);
    }
    .brand {
      position: relative;
      text-align: center;
      color: var(--ink);
      padding: 2rem 1rem;
    }
    .logo {
      width: 88px;
      height: 66px;
      color: var(--brown);
    }
    h1 {
      margin: 0.75rem 0 0.5rem;
      font-size: 2.6rem;
    }
    p {
      margin: 0;
      color: #5e4a41;
      font-size: 1rem;
    }
    .actions {
      display: grid;
      gap: 0.6rem;
      margin-top: 1.25rem;
    }
  `,
})
export class Welcome {
  protected name = signal('Beauty & Care');

  constructor() {
    inject(Catalog)
      .settings()
      .then((s) => this.name.set(s.salonName))
      .catch(() => {});
  }
}
