# Backend — etapa TMDB

Estado: função publicada pelo proprietário como `quick-processor`; busca remota verificada. O frontend usa esse nome em `backend-config.mjs`. Os passos abaixo descrevem a criação original; em republicações use a função existente `quick-processor`.
O catálogo continua local até a etapa de autenticação e sincronização.

## Publicação pelo painel

1. Confirmar a Project URL do VIDOnVIDO. Não usar a URL do projeto Lista Inteligente.
2. Em Edge Functions → Secrets, cadastrar `TMDB_READ_TOKEN` com o Token de Leitura da API do TMDB (sem `Bearer `). Nunca colocar esse valor no GitHub.
3. Em Edge Functions, criar `tmdb-proxy` pelo editor e colar o conteúdo de `functions/tmdb-proxy/index.ts`.
4. Publicar com a verificação de JWT legado desligada para esta função. Ela fornece somente metadados públicos; não acessa usuários ou tabelas. A publishable key não é um JWT.
5. Testar pelo site/origem `https://pedrozaquieu.github.io`, inclusive busca, detalhe, recomendação e importação em massa.
6. Preencher `backend-config.mjs` com a Project URL sem `/rest/v1/`, ativar `enabled` e publicar o frontend após a função estar disponível.

Alternativa CLI: `supabase functions deploy tmdb-proxy --project-ref <ref> --no-verify-jwt` depois de cadastrar o segredo no painel.

## Limites desta etapa

- Lista fechada de rotas GET e parâmetros, timeout e erros sem conteúdo sensível.
- CORS permite somente a origem publicada. CORS e a chave pública não são autenticação nem proteção contra scripts externos.
- Cache de cinco minutos e limite de 120 consultas externas/minuto por instância. Não constituem uma quota global: instâncias adicionais reiniciam essa contagem. Antes de divulgação ampla, implementar limites distribuídos e proteção de abuso.
- Nenhuma chave administrativa é necessária. Não há login, migração ou dados de contas implementados nesta etapa.
- A integração fica desativada até configurar o projeto e verificar a função remota; mantém o acesso local existente durante a preparação.

## Verificação

`npm test` cobre cache, destino fixo, restrição de rotas, parâmetros, métodos, origem, configuração ausente, erros e limite por instância. `npm run check` verifica a sintaxe do frontend. Os testes usam respostas simuladas, não comprovam implantação no Supabase.
