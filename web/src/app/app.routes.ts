import { Routes } from '@angular/router';
import { adminGuard, authGuard, guestGuard, homeRedirect } from './core/auth';
import { Shell } from './layout/shell';

export const routes: Routes = [
  { path: '', pathMatch: 'full', canActivate: [homeRedirect], children: [] },
  {
    path: 'bem-vindo',
    canActivate: [guestGuard],
    loadComponent: () => import('./pages/welcome').then((m) => m.Welcome),
  },
  { path: 'entrar', canActivate: [guestGuard], loadComponent: () => import('./pages/login').then((m) => m.Login) },
  {
    path: 'cadastro',
    canActivate: [guestGuard],
    loadComponent: () => import('./pages/register').then((m) => m.Register),
  },
  {
    path: '',
    component: Shell,
    canActivate: [authGuard],
    children: [
      { path: 'inicio', loadComponent: () => import('./pages/client/home').then((m) => m.Home) },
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
        path: 'admin',
        canActivate: [adminGuard],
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
        ],
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
