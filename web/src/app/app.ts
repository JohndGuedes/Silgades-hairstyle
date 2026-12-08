import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Toasts } from './core/toast';
import { AppUpdate } from './ui/app-update';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Toasts, AppUpdate],
  template: `<router-outlet /><app-toasts /><app-update />`,
})
export class App {}
