export declare class ConfigError extends Error {}

export declare function loadConfig(): {
  fullConf: object;
  redactedConf: object;
};
