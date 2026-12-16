import type { WebPreferences } from "electron";
import path from "node:path";

/**
 * Preferências de segurança obrigatórias do renderer.
 * nodeIntegration permanece desligado; contextIsolation ligado; sandbox ligado.
 */
export function createSecureWebPreferences(preloadPath: string): WebPreferences {
  return {
    preload: path.normalize(preloadPath),
    contextIsolation: true,
    nodeIntegration: false,
    nodeIntegrationInWorker: false,
    nodeIntegrationInSubFrames: false,
    sandbox: true,
    webSecurity: true,
    allowRunningInsecureContent: false,
    experimentalFeatures: false,
  };
}
