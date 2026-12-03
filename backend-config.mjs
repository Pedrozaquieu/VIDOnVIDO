// Public configuration. Enable only after deploying and checking tmdb-proxy.
export const backend = Object.freeze({
  enabled: true,
  // Activate only after accounts.sql and username-login have been deployed and tested.
  accountsEnabled: false,
  functionName: 'quick-processor',
  url: 'https://pqelbsscmnmqweoifnwa.supabase.co',
  publishableKey: 'sb_publishable_un4ws3ziGXqnGboory-oAA_0Nx5TIqF',
});
