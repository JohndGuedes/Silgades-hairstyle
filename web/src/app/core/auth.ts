import { HttpInterceptorFn } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { Api, Session } from './api';
import { User } from './models';

const TOKEN_KEY = 'salao.token';
const USER_KEY = 'salao.user';

@Injectable({ providedIn: 'root' })
export class Auth {
  private api = inject(Api);
  private router = inject(Router);

  readonly token = signal<string | null>(localStorage.getItem(TOKEN_KEY));
  readonly user = signal<User | null>(readUser());
  readonly isLoggedIn = computed(() => !!this.token());
  readonly isAdmin = computed(() => this.user()?.role === 'admin');

  constructor() {
    // Atualiza os dados do usuário (ex.: virou admin) sem bloquear a abertura do app.
    // (adiado: o interceptor injeta Auth e criaria dependência circular no construtor)
    if (this.token()) queueMicrotask(() => this.api.me().then((u) => this.setUser(u), () => {}));
  }

  async login(email: string, password: string) {
    this.start(await this.api.login(email, password));
  }
  async register(data: { name: string; email: string; phone?: string; password: string }) {
    this.start(await this.api.register(data));
  }
  async loginGoogle(credential: string) {
    this.start(await this.api.loginGoogle(credential));
  }

  setUser(user: User) {
    this.user.set(user);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }

  logout() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    this.token.set(null);
    this.user.set(null);
    this.router.navigateByUrl('/entrar');
  }

  homeUrl() {
    return this.isAdmin() ? '/admin/agenda' : '/inicio';
  }

  private start(session: Session) {
    localStorage.setItem(TOKEN_KEY, session.token);
    this.token.set(session.token);
    this.setUser(session.user);
  }
}

function readUser(): User | null {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) ?? 'null');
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
      if (err.status === 401 && token) auth.logout();
      return throwError(() => err);
    }),
  );
};

export const authGuard: CanActivateFn = () => {
  const auth = inject(Auth);
  return auth.isLoggedIn() || inject(Router).parseUrl('/entrar');
};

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
