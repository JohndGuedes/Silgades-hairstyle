import { Injectable, inject } from '@angular/core';
import { Api } from './api';
import { Professional, Service, Settings } from './models';

/** Cache leve do catálogo público, compartilhado entre as telas do cliente. */
@Injectable({ providedIn: 'root' })
export class Catalog {
  private api = inject(Api);
  private servicesP?: Promise<Service[]>;
  private settingsP?: Promise<Settings>;
  private prosP = new Map<string, Promise<Professional[]>>();

  services(): Promise<Service[]> {
    this.servicesP ??= this.api.services().catch((e) => {
      this.servicesP = undefined;
      throw e;
    });
    return this.servicesP;
  }

  async service(id: string): Promise<Service | undefined> {
    return (await this.services()).find((s) => s.id === id);
  }

  professionals(serviceId: string): Promise<Professional[]> {
    let p = this.prosP.get(serviceId);
    if (!p) {
      p = this.api.professionals(serviceId).catch((e) => {
        this.prosP.delete(serviceId);
        throw e;
      });
      this.prosP.set(serviceId, p);
    }
    return p;
  }

  settings(): Promise<Settings> {
    this.settingsP ??= this.api.settings().catch((e) => {
      this.settingsP = undefined;
      throw e;
    });
    return this.settingsP;
  }
}
