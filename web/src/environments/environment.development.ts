export const environment = {
  // Local = validação antes da produção: API de teste (porta 3334, banco separado; `npm run dev` em api/).
  // Usa o mesmo host da página: funciona em localhost e pelo IP da rede (celular).
  apiUrl: `http://${location.hostname}:3334`,
  timezone: 'America/Sao_Paulo',
};
