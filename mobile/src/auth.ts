import * as SecureStore from 'expo-secure-store';
import { createAuth, type Identity } from './api';

export const auth = createAuth({
  async read() {
    const raw = await SecureStore.getItemAsync('wystawiacz.auth');
    return raw ? JSON.parse(raw) as { refresh: string; identity: Identity } : null;
  },
  async write(value) {
    if (!value) {
      await SecureStore.deleteItemAsync('wystawiacz.auth');
      return;
    }
    await SecureStore.setItemAsync('wystawiacz.auth', JSON.stringify(value));
  },
});
