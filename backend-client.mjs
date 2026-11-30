import { backend } from './backend-config.mjs';

export async function backendApi(path, params = {}) {
  if (!backend.url || !backend.publishableKey) throw Error('A conexão do site ainda está sendo configurada.');
  const url = new URL(`${backend.url}/functions/v1/${backend.functionName}`);
  url.search = new URLSearchParams({ ...params, path }).toString();
  let response;
  try {
    response = await fetch(url, {
      headers: { apikey: backend.publishableKey },
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw Error('Não foi possível conectar ao catálogo. Confira a internet e tente novamente.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw Error(data?.error || 'A conexão do catálogo está indisponível. Tente novamente.');
  if (!data) throw Error('O catálogo retornou uma resposta inválida.');
  return data;
}
