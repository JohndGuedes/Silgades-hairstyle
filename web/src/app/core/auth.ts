import { HttpInterceptorFn } from '@angular/common/http';
import { Injectable, computed, inject, isDevMode, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { Api, Session } from './api';
import { Role, User } from './models';

const TOKEN_KEY = 'salao.token';
const USER_KEY = 'salao.user';
/** Como a pessoa entrou da última vez neste aparelho (não é apagado ao sair). */
const LAST_LOGIN_KEY = 'salao.lastLogin';

/** Último e-mail que entrou neste aparelho, para já vir preenchido. */
const LAST_EMAIL_KEY = 'salao.lastEmail';

/** "Ver o app como" (só no ambiente local). */
const VIEW_AS_KEY = 'salao.viewAs';

export function lastEmail(): string {
  try {
    return localStorage.getItem(LAST_EMAIL_KEY) ?? '';
  } catch {
    return '';
  }
}

export type LoginMethod = 'apple' | 'google' | 'email';

export function lastLoginMethod(): LoginMethod | null {
  try {
    const v = localStorage.getItem(LAST_LOGIN_KEY);
    return v === 'apple' || v === 'google' || v === 'email' ? v : null;
  } catch {
    return null;
  }
}

/**
 * Onde a sessão fica: "manter conectado" → localStorage (sobrevive a fechar o app);
 * sem marcar → sessionStorage (some ao fechar o app/aba).
 */
function sessionStore(): Storage | null {
  try {
    if (localStorage.getItem(TOKEN_KEY)) return localStorage;
    if (sessionStorage.getItem(TOKEN_KEY)) return sessionStorage;
  } catch {
    // sem armazenamento (aba privada)
  }
  return null;
}

@Injectable({ providedIn: 'root' })
export class Auth {
  private api = inject(Api);
  private router = inject(Router);

  readonly token = signal<string | null>(sessionStore()?.getItem(TOKEN_KEY) ?? null);
  readonly user = signal<User | null>(readUser());
  readonly isLoggedIn = computed(() => !!this.token());
  /**
   * Só no ambiente local: o admin escolhe ver as telas como dona ou cliente. Muda apenas o que aparece;
   * para o servidor a conta continua sendo admin.
   */
  readonly canViewAs = computed(() => isDevMode() && this.user()?.role === 'admin');
  private viewAs = signal<Role | null>(sessionStorage.getItem(VIEW_AS_KEY) as Role | null);
  /** Cargo que vale para as telas. */
  readonly role = computed<Role | undefined>(() => (this.canViewAs() && this.viewAs()) || this.user()?.role);
  /** Admin do sistema: tudo, inclusive usuários, cargos e logs. */
  readonly isAdmin = computed(() => this.role() === 'admin');
  /** Equipe do salão (dona ou admin): agenda e gestão do salão. */
  readonly isStaff = computed(() => this.role() === 'admin' || this.role() === 'owner');

  constructor() {
    // Atualiza os dados do usuário (ex.: virou admin) sem bloquear a abertura do app.
    // (adiado: o interceptor injeta Auth e criaria dependência circular no construtor)
    // "Manter conectado": cada abertura troca o token por um novo de 90 dias,
    // então quem usa o app não precisa entrar de novo.
    if (this.token()) {
      queueMicrotask(() => {
        const remembered = sessionStore() === localStorage;
        const update = remembered
          ? this.api.refresh().then((s) => this.save(s, true))
          : this.api.me().then((u) => this.setUser(u));
        update.catch(() => {});
      });
    }
  }

  async login(email: string, password: string, remember = true) {
    this.start(await this.api.login(email, password, remember), 'email', remember);
  }
  async register(data: { name: string; email: string; phone?: string; password: string }, remember = true) {
    this.start(await this.api.register({ ...data, remember }), 'email', remember);
  }
  /** "Esqueci a senha": grava a senha nova e já entra. */
  async resetPassword(email: string, code: string, password: string, remember = true) {
    this.start(await this.api.resetPassword({ email, code, password, remember }), 'email', remember);
  }
  async loginGoogle(credential: string) {
    this.start(await this.api.loginGoogle(credential), 'google');
  }
  async loginApple(idToken: string, name?: string) {
    this.start(await this.api.loginApple(idToken, name), 'apple');
  }

  setUser(user: User) {
    this.user.set(user);
    (sessionStore() ?? localStorage).setItem(USER_KEY, JSON.stringify(user));
  }

  setViewAs(role: Role) {
    sessionStorage.setItem(VIEW_AS_KEY, role);
    this.viewAs.set(role);
    this.router.navigateByUrl(this.homeUrl());
  }

  /** `server`: também encerra a sessão no servidor (não quando ela já caiu, ex.: 401). */
  logout(server = true) {
    if (server && this.token()) this.api.logout().catch(() => {});
    // Saiu da conta: este aparelho para de receber notificações (o servidor também esquece).
    navigator.serviceWorker
      ?.getRegistration()
      .then((r) => r?.pushManager?.getSubscription())
      .then((s) => s?.unsubscribe())
      .catch(() => {});
    for (const store of [localStorage, sessionStorage]) {
      store.removeItem(TOKEN_KEY);
      store.removeItem(USER_KEY);
    }
    sessionStorage.removeItem(VIEW_AS_KEY);
    this.viewAs.set(null);
    this.token.set(null);
    this.user.set(null);
    this.router.navigateByUrl('/bem-vindo');
  }

  homeUrl() {
    if (this.isStaff()) return '/admin/agenda';
    // Cadastrou com senha e não confirmou o e-mail: abre a confirmação (dá para pular).
    return this.user()?.emailVerified === false ? '/confirmar-email' : '/inicio';
  }

  private start(session: Session, method: LoginMethod, remember = true) {
    localStorage.setItem(LAST_LOGIN_KEY, method);
    localStorage.setItem(LAST_EMAIL_KEY, session.user.email ?? '');
    this.save(session, remember);
  }

  /** Grava a sessão no armazenamento certo e apaga a do outro. */
  private save(session: Session, remember: boolean) {
    const [keep, drop] = remember ? [localStorage, sessionStorage] : [sessionStorage, localStorage];
    drop.removeItem(TOKEN_KEY);
    drop.removeItem(USER_KEY);
    keep.setItem(TOKEN_KEY, session.token);
    keep.setItem(USER_KEY, JSON.stringify(session.user));
    this.token.set(session.token);
    this.user.set(session.user);
  }
}

function readUser(): User | null {
  try {
    return JSON.parse(sessionStore()?.getItem(USER_KEY) ?? 'null');
  } catch {
    return null;
  }
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(Auth);
  const token = auth.token();
  const request = token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
  return next(request).pipe(
    catchError((err) => {
      if (err.status === 401 && token) auth.logout(false);
      return throwError(() => err);
    }),
  );
};

export const authGuard: CanActivateFn = () => {
  const auth = inject(Auth);
  return auth.isLoggedIn() || inject(Router).parseUrl('/bem-vindo');
};

/** Telas da dona e do admin. */
export const staffGuard: CanActivateFn = () => {
  const auth = inject(Auth);
  return auth.isStaff() || inject(Router).parseUrl(auth.homeUrl());
};

/** Telas só do admin do sistema. */
export const adminGuard: CanActivateFn = () => {
  const auth = inject(Auth);
  return auth.isAdmin() || inject(Router).parseUrl(auth.homeUrl());
};

export const guestGuard: CanActivateFn = () => {
  const auth = inject(Auth);
  return !auth.isLoggedIn() || inject(Router).parseUrl(auth.homeUrl());
};

export const homeRedirect: CanActivateFn = () => {
  const auth = inject(Auth);
  return inject(Router).parseUrl(auth.isLoggedIn() ? auth.homeUrl() : '/bem-vindo');
};
