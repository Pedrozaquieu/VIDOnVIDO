# Ativar contas no VIDOnVIDO

Implementação preparada; `accountsEnabled` permanece `false` até validar o backend. Nenhum catálogo existente é apagado.

## 1. Banco

No projeto VIDOnVIDO, abra **SQL Editor → New query**. Cole e execute todo o arquivo [`accounts.sql`](accounts.sql).

Ele cria o perfil com username único, regras de acesso por usuário, a busca privada de e-mail e o limite de tentativas de login. Não crie uma função pública que devolva o e-mail por username. Não habilite leitura anônima das tabelas.

## 2. Função

Em **Edge Functions**, crie `username-login`. Para usar o editor do painel, cole todo o conteúdo de [`username-login-dashboard.ts`](username-login-dashboard.ts) e publique. Esse arquivo é uma versão de arquivo único de `functions/username-login/`.

Em Settings da função, deixe **Verify JWT with legacy secret** desligado: o visitante ainda não possui sessão no momento de entrar. A função autentica as credenciais no Supabase Auth antes de devolver uma sessão.

`SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` são variáveis do ambiente das Edge Functions. A service role nunca deve ir para o frontend, GitHub, configuração pública ou chat. Nenhuma alteração na função TMDB `quick-processor` é necessária.

## 3. Authentication

- Habilite o provedor Email e cadastro de novos usuários.
- Mantenha a confirmação de e-mail habilitada e configure senha mínima de 8 caracteres.
- Em URL Configuration, use Site URL `https://pedrozaquieu.github.io/VIDOnVIDO/` e inclua a mesma URL em Redirect URLs.
- Para uso por outras pessoas, configure SMTP próprio. O serviço de e-mail padrão do Supabase tem restrições de destinatários e envio; sem SMTP validado, confirmação e recuperação podem não chegar aos visitantes.
- Não configure expiração por inatividade, duração máxima curta ou sessão única se deseja que as pessoas continuem conectadas entre visitas.

## 4. Validar antes de exigir login

Em uma cópia local de teste, habilite `accountsEnabled: true` em `backend-config.mjs` e execute `npm ci`, `npm run build:auth`. O frontend deve ser servido junto de `account-ui.mjs`, `account-utils.mjs`, `catalog-sync.mjs` e `auth-client.bundle.js`. A origem de teste precisa ser explicitamente autorizada no CORS da função; não use wildcard.

Teste com duas contas próprias:

1. Cadastro → confirmação de e-mail → usuário e senha (sem e-mail).
2. Username repetido, senha errada, username desconhecido e limite de tentativas.
3. Recarregar e fechar/reabrir navegador: mesma conta continua conectada.
4. Configurações → Sair da conta: volta ao login; segunda conta não vê o catálogo da primeira.
5. Recuperação via e-mail → nova senha → login.
6. Importar catálogo anterior explicitamente na conta correta.

Depois da validação, altere apenas `accountsEnabled` para `true`, faça push e confirme o deploy. Não ative antes de configurar banco, função e e-mail.

## Escopo desta etapa

- Contas reais no Supabase Auth; senha nunca é salva pelo app.
- Sessão persistente e renovação automática pelo SDK. Revogação, limpeza do navegador, modo privado ou políticas do servidor podem exigir entrar novamente.
- Perfil e e-mail protegidos no servidor. Username não editável nesta etapa.
- Catálogo, status, notas, títulos editados, playlists e seus controles de compartilhamento são persistidos no Supabase por conta. O site carrega a nuvem ao entrar e verifica atualizações a cada 15 segundos enquanto visível, ao voltar à janela e ao recuperar conexão. O catálogo antigo só é incorporado por ação explícita.
- Links de playlists existentes ficam preservados no servidor; ao exigir login, o destinatário precisará entrar para abrir o site. Acesso público sem conta pode ser adicionado separadamente.
- Separação local não é criptografia contra alguém com acesso ao armazenamento do próprio aparelho. A tabela vnv_catalogs tem RLS e RPCs que usam exclusivamente auth.uid(). Escritas usam revisão esperada para rejeitar sobrescritas por versões antigas. Pendências de rede ficam no aparelho até o envio; conflitos devem ser exportados antes de escolher a versão da nuvem.

## Teste obrigatório de sincronização

Após preparar banco e função, use a mesma conta em dois navegadores/aparelhos: adicione um filme, altere status e nota, crie/renomeie uma playlist e confira no segundo. Exclua um item e confira novamente. O indicador deve mostrar **Salvo na nuvem** antes de fechar. Abra duas versões desatualizadas e altere ambas: a segunda escrita deve avisar conflito, nunca apagar a primeira silenciosamente. Em Configurações, exporte as pendências antes de escolher **Usar versão da nuvem**. O JSON exportado contém snapshots `pending[].db`, que podem ser separados em um backup padrão para restauração manual. Limite inicial de 5 MB por acervo; falhas de tamanho ou rede preservam as pendências localmente.

O mesmo `accounts.sql` agora inclui tudo. Como ainda não foi executado, use a versão atual completa. Não é necessário executar uma versão antiga primeiro.
