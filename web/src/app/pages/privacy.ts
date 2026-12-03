import { Component, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { Router } from '@angular/router';
import { Catalog } from '../core/catalog';
import { Icon } from '../ui/icon';

/** Estilo das páginas legais (privacidade e termos). */
export const LEGAL_STYLES = `
    :host {
      display: block;
      min-height: 100dvh;
      background: var(--bg);
    }
    .page {
      width: min(680px, 100%);
      margin: 0 auto;
      padding: calc(env(safe-area-inset-top) + 1rem) 1.25rem calc(env(safe-area-inset-bottom) + 3rem);
      line-height: 1.6;
    }
    .back {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      margin: 0 0 1rem -0.4rem;
      padding: 0.4rem;
      border: 0;
      background: none;
      color: var(--text);
      font: inherit;
      font-weight: 700;
      cursor: pointer;
    }
    .back app-icon {
      width: 18px;
      height: 18px;
    }
    h1 {
      margin: 0 0 0.25rem;
      font-size: 1.6rem;
      line-height: 1.2;
    }
    h2 {
      margin: 1.75rem 0 0.4rem;
      font-size: 1.05rem;
    }
    p,
    ul {
      margin: 0 0 0.75rem;
    }
    ul {
      padding-left: 1.2rem;
    }
    li + li {
      margin-top: 0.35rem;
    }
`;

/** Política de privacidade (pública: o Google e as clientes acessam sem login). */
@Component({
  selector: 'app-privacy',
  imports: [Icon],
  template: `
    <main class="page">
      <button type="button" class="back" (click)="back()">
        <app-icon name="chevron-left" /> Voltar
      </button>

      <h1>Política de privacidade</h1>
      <p class="muted">{{ name() }} · atualizada em 2 de dezembro de 2026</p>

      <p>
        Este app serve para você agendar horários no salão {{ name() }}. Aqui explicamos, de forma simples,
        quais dados guardamos, para quê, e como você pode pedir para vê-los ou apagá-los, conforme a
        Lei Geral de Proteção de Dados (LGPD, Lei nº 13.709/2018).
      </p>

      <h2>Quais dados guardamos</h2>
      <ul>
        <li><strong>Cadastro:</strong> nome, e-mail e, se você informar, o número de WhatsApp.</li>
        <li><strong>Senha:</strong> guardada de forma criptografada. Ninguém do salão consegue vê-la.</li>
        <li>
          <strong>Login com Google:</strong> se você entrar com o Google, recebemos apenas seu nome e e-mail.
          Não temos acesso à sua senha do Google nem a outros dados da sua conta.
        </li>
        <li>
          <strong>Agendamentos:</strong> serviço, profissional, data, horário, valor e as observações que você
          ou o salão escreverem.
        </li>
      </ul>

      <h2>Para que usamos</h2>
      <ul>
        <li>Marcar, remarcar e cancelar seus horários.</li>
        <li>Falar com você sobre os seus agendamentos, por WhatsApp ou e-mail.</li>
        <li>Enviar o código de recuperação de senha, quando você pedir.</li>
      </ul>
      <p>Não usamos seus dados para propaganda e não os vendemos nem compartilhamos com outras empresas.</p>

      <h2>Onde ficam</h2>
      <p>
        Os dados ficam em um servidor do próprio salão. O acesso pela internet passa pela Cloudflare, que
        protege a conexão (https) e não usa seus dados para outros fins. Só o salão tem acesso às
        informações dos agendamentos.
      </p>

      <h2>Dados no seu aparelho</h2>
      <p>
        O app guarda no seu navegador apenas o necessário para manter você conectada e lembrar a forma de
        login usada por último. Não usamos cookies de propaganda nem ferramentas de rastreamento.
      </p>

      <h2>Por quanto tempo</h2>
      <p>
        Enquanto sua conta existir. Se você pedir a exclusão, apagamos seu cadastro e seu histórico de
        agendamentos, exceto o que a lei exigir que seja mantido.
      </p>

      <h2>Seus direitos</h2>
      <p>
        Você pode, a qualquer momento, pedir para ver, corrigir ou apagar seus dados. Nome e WhatsApp podem
        ser alterados no próprio app, em Perfil. Para os demais pedidos, inclusive a exclusão da conta, fale
        com o salão pelo WhatsApp ou pessoalmente.
      </p>

      <h2>Mudanças</h2>
      <p>Se esta política mudar, a nova versão aparece nesta página com a data atualizada.</p>
    </main>
  `,
  styles: LEGAL_STYLES,
})
export class Privacy {
  private location = inject(Location);
  private router = inject(Router);
  protected name = signal('Sil Guedes');

  constructor() {
    inject(Catalog)
      .settings()
      .then((s) => s.salonName && this.name.set(s.salonName))
      .catch(() => {});
  }

  /** Veio de dentro do app: volta. Abriu o link direto: vai para o início. */
  protected back() {
    if (history.length > 1 && document.referrer.startsWith(location.origin)) this.location.back();
    else this.router.navigateByUrl('/');
  }
}
