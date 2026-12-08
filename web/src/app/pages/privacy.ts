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
    .mark {
      display: block;
      width: 64px;
      height: 64px;
      margin: 0 0 0.5rem;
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

      <img class="mark" src="logo/logo.webp" alt="" width="64" height="64" />
      <h1>Política de privacidade</h1>
      <p class="muted">{{ name() }} · atualizada em 8 de dezembro de 2026</p>

      <p>
        Este app serve para você agendar horários no salão {{ name() }}. Aqui explicamos, de forma simples,
        quais dados guardamos, para quê, e como você pode pedir para vê-los ou apagá-los, conforme a
        Lei Geral de Proteção de Dados (LGPD, Lei nº 13.709/2018).
      </p>

      <h2>Quem cuida dos seus dados</h2>
      <p>
        O responsável pelos seus dados (controlador, pela LGPD) e o contato para qualquer assunto de privacidade
        é <strong>{{ controller() || 'o salão ' + name() }}</strong>@if (email(); as e) {, pelo e-mail
        <a [href]="'mailto:' + e">{{ e }}</a>}.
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
        <li>
          <strong>Comprovante do Pix:</strong> se você pagar por Pix e anexar o comprovante, guardamos o arquivo e o
          resultado da conferência automática (valor, nome de quem recebeu, data e código da transação). A leitura é
          feita no servidor do salão, sem enviar o arquivo a outras empresas, e quem confirma é sempre uma pessoa.
        </li>
      </ul>

      <h2>Notificações no celular</h2>
      <p>
        Só enviamos notificações se você ativar, e só no aparelho em que ativou. Para isso guardamos o endereço de
        notificação que o aparelho cria. A entrega passa pelo serviço do próprio aparelho ou navegador (Apple, Google,
        Microsoft ou Mozilla), com o conteúdo criptografado. Desative quando quiser em Perfil. Ao sair da conta, elas
        também param.
      </p>

      <h2>Para que usamos</h2>
      <ul>
        <li>Marcar, remarcar e cancelar seus horários.</li>
        <li>Conferir o pagamento, quando você paga por Pix.</li>
        <li>Falar com você sobre os seus agendamentos, por WhatsApp ou e-mail.</li>
        <li>Enviar o código de recuperação de senha, quando você pedir.</li>
      </ul>
      <p>Não usamos seus dados para propaganda e não os vendemos. As empresas que ajudam o app a funcionar estão explicadas abaixo.</p>

      <h2>Onde ficam</h2>
      <p>
        Os dados ficam em um servidor do próprio salão. O acesso pela internet passa pela Cloudflare, que
        protege a conexão (https) e também conta as visitas (veja abaixo). Só o salão tem acesso às
        informações dos agendamentos.
      </p>

      <h2>Dados no seu aparelho</h2>
      <p>
        O app guarda no seu navegador apenas o necessário para manter você conectada e lembrar a forma de
        login usada por último. Não usamos cookies de propaganda.
      </p>

      <h2>Contagem de visitas</h2>
      <p>
        Para saber quantas visitas o site recebe e se ele está abrindo rápido, usamos o Web Analytics da
        Cloudflare. Ele registra a página visitada, o site de onde a visita veio, o país, o tipo de aparelho e de
        navegador e o tempo de carregamento. Não usa cookies, não guarda nada no seu aparelho e não serve para
        propaganda. Não enviamos a ele seu nome, e-mail, telefone nem o conteúdo dos seus agendamentos.
      </p>

      <h2>Registros de segurança</h2>
      <p>
        Para proteger as contas, guardamos quando cada pessoa entra e sai do app, as ações feitas (como
        agendar ou cancelar), o IP e o tipo de aparelho. Esses registros técnicos ficam guardados por até
        30 dias, e servem só para segurança e para resolver problemas.
      </p>

      <h2>Por quanto tempo</h2>
      <p>
        Enquanto sua conta existir. Quando você exclui a conta, apagamos na hora seu cadastro e seu
        histórico de agendamentos, e tiramos dos registros de segurança seu nome, IP e aparelho.
      </p>

      <h2>Seus direitos</h2>
      <p>Pela LGPD, você pode, a qualquer momento e sem custo:</p>
      <ul>
        <li><strong>Ver e corrigir</strong> seus dados: nome e WhatsApp, em Perfil › Editar meus dados.</li>
        <li>
          <strong>Receber uma cópia</strong> de tudo o que guardamos sobre você: em Perfil › Baixar meus dados.
        </li>
        <li>
          <strong>Excluir a conta e os dados</strong>: em Perfil › Excluir minha conta. A exclusão é feita na
          hora, e os horários marcados são cancelados.
        </li>
        <li>
          <strong>Sair de todos os aparelhos</strong> ou tirar dúvidas: fale com o salão pelo WhatsApp ou
          pessoalmente.
        </li>
      </ul>
      @if (email(); as e) {
        <p>
          Para qualquer pedido sobre seus dados, escreva para <a [href]="'mailto:' + e">{{ e }}</a>. Respondemos
          em até 15 dias.
        </p>
      }

      <h2>Mudanças</h2>
      <p>Se esta política mudar, a nova versão aparece nesta página com a data atualizada.</p>
    </main>
  `,
  styles: LEGAL_STYLES + `
    a {
      color: var(--accent-text);
      font-weight: 700;
      overflow-wrap: anywhere;
    }
  `,
})
export class Privacy {
  private location = inject(Location);
  private router = inject(Router);
  protected name = signal('Sil Guedes');
  protected controller = signal<string | null>(null);
  protected email = signal<string | null>(null);

  constructor() {
    inject(Catalog)
      .settings()
      .then((s) => {
        if (s.salonName) this.name.set(s.salonName);
        this.controller.set(s.privacy?.controller ?? null);
        this.email.set(s.privacy?.email ?? null);
      })
      .catch(() => {});
  }

  /** Veio de dentro do app: volta. Abriu o link direto: vai para o início. */
  protected back() {
    if (history.length > 1 && document.referrer.startsWith(location.origin)) this.location.back();
    else this.router.navigateByUrl('/');
  }
}
