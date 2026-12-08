import { Component, computed, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { Catalog } from '../core/catalog';
import { Icon } from '../ui/icon';
import { LEGAL_STYLES } from './privacy';

/** Termos de uso (públicos: o Google e as clientes acessam sem login). */
@Component({
  selector: 'app-terms',
  imports: [Icon, RouterLink],
  template: `
    <main class="page">
      <button type="button" class="back" (click)="back()">
        <app-icon name="chevron-left" /> Voltar
      </button>

      <img class="mark" src="logo/logo.webp" alt="" width="64" height="64" />
      <h1>Termos de uso</h1>
      <p class="muted">{{ name() }} · atualizados em 7 de dezembro de 2026</p>

      <p>
        Este app é do salão {{ name() }} e serve para você ver os serviços e agendar, remarcar ou cancelar
        seus horários. Ao usar o app, você concorda com estes termos.
      </p>

      <h2>Sua conta</h2>
      <ul>
        <li>Use seus dados verdadeiros (nome e WhatsApp), para o salão conseguir falar com você.</li>
        <li>A conta é pessoal. Não compartilhe sua senha.</li>
        <li>Você pode entrar com e-mail e senha ou com sua conta do Google.</li>
      </ul>

      <h2>Agendamentos</h2>
      <ul>
        <li>O horário fica reservado para você assim que aparece em Meus horários.</li>
        <li>
          Você pode remarcar ou cancelar pelo app até {{ cancelLimit() }} antes do horário. Depois disso,
          fale direto com o salão.
        </li>
        <li>
          Se precisar faltar, avise o quanto antes: o horário fica reservado só para você e outra cliente
          poderia usá-lo.
        </li>
        <li>
          O salão pode remarcar ou cancelar um horário em caso de imprevisto (por exemplo, falta da
          profissional) e vai avisar você pelo WhatsApp.
        </li>
      </ul>

      <h2>Preços e pagamento</h2>
      <p>
        Os valores mostrados no app são os do serviço no momento do agendamento. O pagamento pode
        ser feito no salão, no dia do atendimento, ou por Pix, quando essa opção aparecer no app. O Pix vai
        direto para a conta do salão. Depois de pagar, você anexa o comprovante, o app confere os dados escritos
        nele e o salão confirma o recebimento. Se um horário já pago for
        cancelado, fale com o salão para combinar a devolução.
      </p>

      <h2>Uso do app</h2>
      <p>
        Não use o app para marcar horários falsos ou em nome de outras pessoas sem autorização. Contas usadas
        dessa forma podem ser bloqueadas.
      </p>

      <h2>Disponibilidade</h2>
      <p>
        Fazemos o possível para o app funcionar sempre, mas ele pode ficar fora do ar por alguns momentos
        (manutenção, internet). Nesses casos, fale com o salão pelo WhatsApp.
      </p>

      <h2>Privacidade</h2>
      <p>
        Como tratamos seus dados está explicado na
        <a routerLink="/privacidade">política de privacidade</a>.
      </p>

      <h2>Mudanças</h2>
      <p>Se estes termos mudarem, a nova versão aparece nesta página com a data atualizada.</p>
    </main>
  `,
  styles: LEGAL_STYLES + `
    a {
      color: var(--accent-text);
      font-weight: 700;
    }
  `,
})
export class Terms {
  private location = inject(Location);
  private router = inject(Router);
  protected name = signal('Sil Guedes');
  private cancelMin = signal<number | null>(null);

  /** "2 horas", "1 dia"... conforme o prazo configurado em Ajustes. */
  protected cancelLimit = computed(() => {
    const min = this.cancelMin();
    if (min === null) return 'o prazo informado pelo salão';
    if (min % 1440 === 0) return `${min / 1440} ${min === 1440 ? 'dia' : 'dias'}`;
    if (min % 60 === 0) return `${min / 60} ${min === 60 ? 'hora' : 'horas'}`;
    return `${min} minutos`;
  });

  constructor() {
    inject(Catalog)
      .settings()
      .then((s) => {
        if (s.salonName) this.name.set(s.salonName);
        if (typeof s.cancelLimitMin === 'number') this.cancelMin.set(s.cancelLimitMin);
      })
      .catch(() => {});
  }

  protected back() {
    if (history.length > 1 && document.referrer.startsWith(location.origin)) this.location.back();
    else this.router.navigateByUrl('/');
  }
}
