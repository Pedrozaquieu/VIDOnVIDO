// Plain JavaScript compatible with Supabase's TypeScript Edge runtime.
// Only public TMDB metadata is exposed. No database or admin key is used.
export function createHandler({ token, origin, fetcher = fetch, now = Date.now }) {
  const cache = new Map();
  let windowStart = 0, requests = 0;
  return async function handler(request) {
    const headers = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Headers': 'apikey, content-type, x-client-info',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Expose-Headers': 'Retry-After',
      'Vary': 'Origin',
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    };
    const reply = (status, error, extra = {}) => new Response(JSON.stringify({ error }), { status, headers: { ...headers, ...extra } });
    if (!origin || request.headers.get('Origin') !== origin) return reply(403, 'Origem não permitida.');
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'GET') return reply(405, 'Método não permitido.');
    if (!token) return reply(503, 'A conexão com o TMDB ainda está sendo configurada.');
    const input = new URL(request.url);
    if (input.search.length > 2000) return reply(400, 'Consulta muito longa.');
    const path = input.searchParams.get('path') || '';
    if (!/^(configuration|search\/(movie|tv|multi)|discover\/(movie|tv)|(movie|tv)\/[1-9]\d{0,9}(\/recommendations)?)$/.test(path)) {
      return reply(400, 'Consulta não permitida.');
    }
    const allowed = {
      language: /^pt-BR$/,
      include_adult: /^false$/,
      query: /^[^\x00-\x1f]{1,200}$/u,
      page: /^(?:[1-9]\d?|[1-4]\d{2}|500)$/,
      append_to_response: /^alternative_titles$/,
      sort_by: /^(popularity|vote_average|primary_release_date|first_air_date|title|name)\.(asc|desc)$/,
      'vote_count.gte': /^\d{1,5}$/,
      'vote_average.gte': /^(?:\d(?:\.\d)?|10)$/,
      with_genres: /^\d{1,5}(?:,\d{1,5}){0,9}$/,
      with_original_language: /^[a-z]{2}$/,
      'primary_release_date.gte': /^\d{4}-\d{2}-\d{2}$/,
      'primary_release_date.lte': /^\d{4}-\d{2}-\d{2}$/,
      'first_air_date.gte': /^\d{4}-\d{2}-\d{2}$/,
      'first_air_date.lte': /^\d{4}-\d{2}-\d{2}$/,
    };
    const params = new URLSearchParams({ language: 'pt-BR', include_adult: 'false' });
    const seen = new Set();
    for (const [key, value] of input.searchParams) {
      if (seen.has(key)) return reply(400, 'Parâmetro repetido.');
      seen.add(key);
      if (key === 'path') continue;
      if (!Object.hasOwn(allowed, key) || !allowed[key].test(value)) return reply(400, 'Parâmetro inválido.');
      params.set(key, value);
    }
    if (path.startsWith('search/') && !params.get('query')?.trim()) return reply(400, 'Informe um título.');
    params.sort();
    const url = `https://api.themoviedb.org/3/${path}?${params}`;
    const time = now();
    const cached = cache.get(url);
    if (cached && cached.expires > time) return new Response(cached.body, { headers });
    // Best-effort instance budget; not a distributed quota or authentication.
    if (time - windowStart >= 60000) { windowStart = time; requests = 0; }
    if (++requests > 120) return reply(429, 'Muitas consultas. Tente novamente em um minuto.', { 'Retry-After': '60' });
    try {
      const upstream = await fetcher(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(15000),
        redirect: 'error',
      });
      if (upstream.status === 429) return reply(429, 'O TMDB está ocupado. Tente novamente em instantes.', { 'Retry-After': '10' });
      if (upstream.status === 404) return reply(404, 'Título não encontrado.');
      if (!upstream.ok) return reply(502, 'Não foi possível consultar o TMDB.');
      const data = await upstream.json();
      const body = JSON.stringify(data);
      if (cache.size >= 250) cache.delete(cache.keys().next().value);
      cache.set(url, { body, expires: time + 300000 });
      return new Response(body, { headers });
    } catch {
      return reply(502, 'O TMDB não respondeu. Tente novamente.');
    }
  };
}

if (typeof Deno !== 'undefined') {
  Deno.serve(createHandler({
    token: Deno.env.get('TMDB_READ_TOKEN'),
    origin: Deno.env.get('ALLOWED_ORIGIN') || 'https://pedrozaquieu.github.io',
  }));
}
