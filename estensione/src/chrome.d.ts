/* Le sole API del browser che l'estensione usa (niente pacchetto di tipi in più). Firefox le offre anche come `chrome`. */

interface InjectionResult<T> {
  result?: T;
}

declare const chrome: {
  runtime: {
    onStartup: { addListener(cb: () => void): void };
    onInstalled: { addListener(cb: () => void): void };
  };
  storage: {
    local: {
      get(keys: string[]): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
      remove(keys: string[]): Promise<void>;
      setAccessLevel?(options: { accessLevel: "TRUSTED_CONTEXTS" }): Promise<void>;
    };
  };
  tabs: {
    query(q: { active: true; currentWindow: true }): Promise<{ id?: number; url?: string; windowId: number }[]>;
    captureVisibleTab(windowId: number, options: { format: "png" }): Promise<string>;
  };
  scripting: {
    executeScript(o: { target: { tabId: number }; files: string[] }): Promise<unknown>;
    executeScript<T>(o: { target: { tabId: number }; func: () => T }): Promise<InjectionResult<T>[]>;
  };
  action: {
    setBadgeText(o: { text: string }): Promise<void>;
    setBadgeBackgroundColor(o: { color: string }): Promise<void>;
  };
  permissions: {
    contains(o: { origins: string[] }): Promise<boolean>;
    request(o: { origins: string[] }): Promise<boolean>;
  };
};
