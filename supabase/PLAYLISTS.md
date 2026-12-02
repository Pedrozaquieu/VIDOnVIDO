# Playlists compartilhadas — ativação

Execute supabase/playlists.sql no SQL Editor do projeto VIDOnVIDO.
A publishable key já configurada é usada. Não há mudança na função TMDB.
Depois teste Compartilhar link em uma playlist e abra em outro navegador.

## Comportamento
- Link #playlist=<UUID> abre uma lista pública por posse do link, sem conta.
- Salvar cópia permite outro nome e não inclui os filmes no catálogo.
- Incorporar alguns ou todos preserva vistos e notas existentes.
- Metadados públicos são copiados; status/nota pessoal não são enviados.
- O emissor atualiza o mesmo link quando salva mudanças. Erros de sincronização
  são avisados e podem ser repetidos em Compartilhar link.
- Excluir uma lista compartilhada revoga o link antes de excluir localmente.
- Chaves de edição ficam apenas em vnv-share-owners no navegador do criador,
  fora do link, dos backups de acervo e do payload público.
  Limpar esse armazenamento perde a capacidade de atualizar/revogar o link.
- Backups antigos são migrados em memória com cópias dos metadados das playlists.
- Social é uma tela WiP, sem feed. PlayParty não está implementada.

## Segurança e limites desta fase
Tabela privada com RLS e sem grants diretos; RPCs dão leitura por UUID aleatório
e escrita por segredo aleatório de 256 bits (apenas hash persistido no banco).
Exclusões deixam tombstone para impedir reaproveitamento de links.
500 filmes/512 KiB por lista e teto global de 1000 registros para limitar
armazenamento antes das contas. Esse teto não substitui rate limiting:
criação anônima pode consumir capacidade; para abertura ampla a mais usuários,
migrar autoria para Supabase Auth e adicionar limites por usuário/IP.
Publicação é explicitamente informada como acessível a quem tiver o link.
O SQL precisa de verificação no projeto antes de considerar os links ativos.
