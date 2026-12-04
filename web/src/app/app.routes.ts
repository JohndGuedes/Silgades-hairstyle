import { Routes } from '@angular/router';
import { adminGuard, authGuard, guestGuard, homeRedirect, staffGuard } from './core/auth';
import { Shell } from './layout/shell';
import { welcomeMatcher } from './pages/welcome-steps';

export const routes: Routes = [
  { path: '', pathMatch: 'full', canActivate: [homeRedirect], children: [] },
  // Abertura, login e cadastro são uma tela só (os passos trocam no lugar, com animação).
  // Uma única rota para os quatro endereços: o componente continua vivo entre os passos.
  {
    matcher: welcomeMatcher,
    canActivate: [guestGuard],
    loadComponent: () => import('./pages/welcome').then((m) => m.Welcome),
  },
  // Públicas: o Google exige os links e as clientes podem ler sem entrar.
  { path: 'privacidade', loadComponent: () => import('./pages/privacy').then((m) => m.Privacy) },
  { path: 'termos', loadComponent: () => import('./pages/terms').then((m) => m.Terms) },
  { path: 'salao', loadComponent: () => import('./pages/salon').then((m) => m.Salon) },
  {
    path: '',
    component: Shell,
    canActivate: [authGuard],
    children: [
      { path: 'inicio', loadComponent: () => import('./pages/client/home').then((m) => m.Home) },
      { path: 'servicos', loadComponent: () => import('./pages/client/services').then((m) => m.Services) },
      {
        path: 'servico/:id',
        loadComponent: () => import('./pages/client/service-detail').then((m) => m.ServiceDetail),
      },
      {
        path: 'agendar/:serviceId/:professionalId',
        loadComponent: () => import('./pages/client/book').then((m) => m.Book),
      },
      { path: 'agendar', redirectTo: 'inicio' },
      {
        path: 'meus-horarios',
        loadComponent: () => import('./pages/client/my-appointments').then((m) => m.MyAppointments),
      },
      { path: 'perfil', loadComponent: () => import('./pages/client/profile').then((m) => m.Profile) },
      {
        path: 'confirmar-email',
        loadComponent: () => import('./pages/client/confirm-email').then((m) => m.ConfirmEmail),
      },
      {
        path: 'admin',
        canActivate: [staffGuard],
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'agenda' },
          { path: 'agenda', loadComponent: () => import('./pages/admin/agenda').then((m) => m.Agenda) },
          { path: 'servicos', loadComponent: () => import('./pages/admin/services').then((m) => m.Services) },
          {
            path: 'equipe',
            loadComponent: () => import('./pages/admin/professionals').then((m) => m.Professionals),
          },
          {
            path: 'equipe/:id',
            loadComponent: () => import('./pages/admin/professional-edit').then((m) => m.ProfessionalEdit),
          },
          { path: 'clientes', loadComponent: () => import('./pages/admin/users').then((m) => m.Users) },
          { path: 'ajustes', loadComponent: () => import('./pages/admin/settings').then((m) => m.SettingsPage) },
          {
            path: 'sistema',
            canActivate: [adminGuard],
            loadComponent: () => import('./pages/admin/system').then((m) => m.SystemPage),
          },
        ],
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
