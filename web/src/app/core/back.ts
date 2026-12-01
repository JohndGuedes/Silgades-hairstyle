import { Location } from '@angular/common';
import { inject } from '@angular/core';
import { Router } from '@angular/router';

/**
 * "Voltar" que desfaz o caminho feito dentro do app (como o voltar do celular).
 * Só quando não há tela anterior do app (abriu o link direto) é que vai para `fallback`,
 * substituindo a página atual para não empilhar histórico.
 *
 * Nunca navegue "para trás" com router.navigate: isso cria uma página NOVA no histórico,
 * e o voltar seguinte leva de volta para onde você estava.
 */
export function injectBack() {
  const router = inject(Router);
  const location = inject(Location);
  return (fallback = '/inicio') => {
    if (router.lastSuccessfulNavigation()?.previousNavigation) location.back();
    else router.navigateByUrl(fallback, { replaceUrl: true });
  };
}
