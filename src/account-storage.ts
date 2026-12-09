import { createContext, useContext } from 'react';

export const PRACTICE_VIEW_KEY = 'certiprep.exam-screen';

const ACCOUNT_PREFIX = 'certiprep.account.';
type StorageName = 'localStorage' | 'sessionStorage';

function practiceStore(name: StorageName, prefix: string) {
  return {
    getItem(key: string) { return globalThis[name].getItem(prefix + key); },
    setItem(key: string, value: string) { globalThis[name].setItem(prefix + key, value); },
    removeItem(key: string) { globalThis[name].removeItem(prefix + key); },
    clear() {
      const store = globalThis[name];
      const keys = Array.from({ length: store.length }, (_, index) => store.key(index));
      for (const key of keys) {
        if (key && (prefix ? key.startsWith(prefix) : key.startsWith('certiprep') && !key.startsWith(ACCOUNT_PREFIX))) {
          store.removeItem(key);
        }
      }
    },
  };
}

export function createPracticeStorage(accountId?: string) {
  const prefix = accountId ? `${ACCOUNT_PREFIX}${encodeURIComponent(accountId)}:` : '';
  return { local: practiceStore('localStorage', prefix), session: practiceStore('sessionStorage', prefix) };
}

export const PracticeStorageContext = createContext(createPracticeStorage());
export const usePracticeStorage = () => useContext(PracticeStorageContext);
