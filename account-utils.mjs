export const normalizeUsername=value=>String(value||'').trim().toLowerCase();
export const validUsername=value=>/^[a-z0-9_]{3,24}$/.test(value);
export function accountStorageKey(userId,kind='data'){
 if(!/^[a-f0-9-]{36}$/i.test(userId||''))throw Error('Identificador de conta inválido.');
 return `vnv-account-${userId}-${kind}`;
}
