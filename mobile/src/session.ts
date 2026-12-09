import * as SecureStore from "expo-secure-store";

const TOKEN_KEY = "myshifts.session.v1";
const EMPLOYEE_KEY = "myshifts.employee.v1";
export interface EmployeeCredentials { phone: string; companyId: string; company: string; token: string }

export const sessionStore = {
  async read(): Promise<string | null> { return SecureStore.getItemAsync(TOKEN_KEY); },
  async write(token: string): Promise<void> {
    if (!/^[a-f0-9]{64}$/.test(token)) throw new Error("The server returned an invalid session token.");
    await SecureStore.setItemAsync(TOKEN_KEY, token, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  },
  async clear(): Promise<void> { await SecureStore.deleteItemAsync(TOKEN_KEY); },
  async readEmployee(): Promise<EmployeeCredentials | null> {
    const raw = await SecureStore.getItemAsync(EMPLOYEE_KEY);
    if (!raw) return null;
    try {
      const value = JSON.parse(raw) as EmployeeCredentials;
      if (value && /^\\d{7,}$/.test(value.phone) && /^(legacy|c[a-f0-9]{12})$/.test(value.companyId) && /^[a-f0-9]{64}$/.test(value.token)) return value;
    } catch { /* discard invalid local data */ }
    await SecureStore.deleteItemAsync(EMPLOYEE_KEY);
    return null;
  },
  async writeEmployee(value: EmployeeCredentials): Promise<void> {
    if (!/^\\d{7,}$/.test(value.phone) || !/^(legacy|c[a-f0-9]{12})$/.test(value.companyId) || !/^[a-f0-9]{64}$/.test(value.token)) throw new Error("Invalid employee credentials.");
    await SecureStore.setItemAsync(EMPLOYEE_KEY, JSON.stringify(value), { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  },
  async clearEmployee(): Promise<void> { await SecureStore.deleteItemAsync(EMPLOYEE_KEY); },
};
