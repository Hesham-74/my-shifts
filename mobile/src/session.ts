import * as SecureStore from "expo-secure-store";

const TOKEN_KEY = "myshifts.session.v1";

export const sessionStore = {
  async read(): Promise<string | null> {
    return SecureStore.getItemAsync(TOKEN_KEY);
  },
  async write(token: string): Promise<void> {
    if (!/^[a-f0-9]{64}$/.test(token)) {
      throw new Error("The server returned an invalid session token.");
    }
    await SecureStore.setItemAsync(TOKEN_KEY, token, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  },
  async clear(): Promise<void> {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  },
};
