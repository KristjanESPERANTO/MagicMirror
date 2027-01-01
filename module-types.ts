export type ModuleProperties = {
  defaults?: object;
  [key: string]: unknown;
  start?(): void;
  getScripts?(): string[];
  getStyles?(): string[];
  getTranslations?(): object;
  getDom?(): HTMLElement;
  getHeader?(): string;
  getTemplate?(): string;
  getTemplateData?(): object;
  notificationReceived?(notification: string, payload: unknown, sender: object): void;
  nunjucksEnvironment?(): void;
  socketNotificationReceived?(notification: string, payload: unknown): void;
  suspend?(): void;
  resume?(): void;
};

export type Logger = {
  debug(message?: unknown, ...optionalParams: unknown[]): void;
  info(message?: unknown, ...optionalParams: unknown[]): void;
  log(message?: unknown, ...optionalParams: unknown[]): void;
  error(message?: unknown, ...optionalParams: unknown[]): void;
  warn(message?: unknown, ...optionalParams: unknown[]): void;
  group(groupTitle?: unknown, ...optionalParams: unknown[]): void;
  groupCollapsed(groupTitle?: unknown, ...optionalParams: unknown[]): void;
  groupEnd(): void;
  time(timerName?: string): void;
  timeEnd(timerName?: string): void;
  timeStamp(timerName?: string): void;
  setLogLevel(level?: string[]): void;
};

declare global {
  class Module {
    [key: string]: any;
    static register(moduleName: string, moduleProperties: ModuleProperties): void;
  }

  var Log: Logger;
  var MM: {
    init(): Promise<void>;
    modulesStarted(moduleObjects: Module[]): void;
    getModules(): Module[];
    sendNotification(notification: string, payload: unknown, sender: Module): void;
    updateDom(module: Module, updateOptions?: object | number): Promise<void>;
    hideModule(module: Module, speed: number, callback: () => void, options?: object): void;
    showModule(module: Module, speed: number, callback: () => void, options?: object): void;
    getAvailableModulePositions: string[];
  };
}

export {};
