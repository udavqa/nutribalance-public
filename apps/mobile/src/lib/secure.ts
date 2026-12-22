// Хранение refresh-токена: Keychain/Keystore на телефоне. В веб-версии (только для разработки) —
// localStorage, так как expo-secure-store в браузере недоступен.
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const web = Platform.OS === "web";

export const secureStorage = {
  get(key: string): Promise<string | null> {
    return web ? Promise.resolve(globalThis.localStorage?.getItem(key) ?? null) : SecureStore.getItemAsync(key);
  },
  async set(key: string, value: string): Promise<void> {
    if (web) globalThis.localStorage?.setItem(key, value);
    else await SecureStore.setItemAsync(key, value);
  },
  async remove(key: string): Promise<void> {
    if (web) globalThis.localStorage?.removeItem(key);
    else await SecureStore.deleteItemAsync(key);
  },
};
