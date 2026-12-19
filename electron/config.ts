/**
 * Configuração do shell Electron.
 * Não lê credenciais de banco — o Next.js permanece responsável pelo backend.
 */

import {
  resolveStationServerOrigin,
  stationConfigPaths,
  type StationUrlSource,
} from "./station-config";
import { DEFAULT_SERVER_ORIGIN } from "./url";

export type ElectronShellMode = "dev" | "desktop" | "station";

export type ElectronConfigIssue = {
  kind: "missing" | "invalid";
  message: string;
};

export type ElectronShellConfig = {
  mode: ElectronShellMode;
  /** Origem HTTP(S) do Next.js central; null se empacotado sem config válida. */
  serverOrigin: string | null;
  /** De onde veio a URL (env, arquivo, default) ou none. */
  serverOriginSource: StationUrlSource;
  /** Problema de configuração em produção; null quando origem resolvida. */
  configIssue: ElectronConfigIssue | null;
  /** Caminhos aceitos para cds-station.json (para UI). */
  exeConfigPath: string | null;
  userDataConfigPath: string | null;
  /** @deprecated alias de serverOrigin para compatibilidade interna. */
  nextDevOrigin: string | null;
  /** Caminho relativo usado para health/readiness. */
  readinessPath: string;
  /** Timeout de uma verificação de health (ms). */
  probeTimeoutMs: number;
  /** Tempo máximo aguardando Next em modo desktop/dev com spawn (ms). */
  readinessTimeoutMs: number;
  /** Intervalo entre tentativas de readiness em modo desktop/dev (ms). */
  readinessPollMs: number;
  /**
   * Se o shell pode iniciar o Next local via inicializador fiscal.
   * Sempre false em modo estação / empacotado.
   */
  allowSpawnNext: boolean;
  /** true quando rodando a partir do instalador/pacote Windows. */
  packaged: boolean;
  windowWidth: number;
  windowHeight: number;
};

export type LoadElectronConfigOptions = {
  packaged?: boolean;
  exeDir?: string;
  userDataDir?: string | null;
  env?: NodeJS.ProcessEnv;
};

function resolveMode(packaged: boolean, env: NodeJS.ProcessEnv): ElectronShellMode {
  if (packaged) return "station";
  const explicit = env.CDS_ELECTRON_MODE?.trim().toLowerCase();
  if (explicit === "station") return "station";
  if (explicit === "desktop") return "desktop";
  if (explicit === "dev") return "dev";
  // Inferência: spawn explícito → desktop local (comando oficial cds:start / electron:dev).
  return env.CDS_ELECTRON_SPAWN_NEXT === "1" ? "desktop" : "station";
}

function spawnsLocalBackend(mode: ElectronShellMode): boolean {
  return mode === "desktop" || mode === "dev";
}

export function loadElectronConfig(options: LoadElectronConfigOptions = {}): ElectronShellConfig {
  const env = options.env ?? process.env;
  const packaged = options.packaged === true;
  const mode = resolveMode(packaged, env);
  const paths = stationConfigPaths({
    packaged,
    exeDir: options.exeDir,
    userDataDir: options.userDataDir ?? null,
  });
  const resolved = resolveStationServerOrigin({
    env,
    packaged,
    exeDir: options.exeDir,
    userDataDir: options.userDataDir ?? null,
    fallback: DEFAULT_SERVER_ORIGIN,
  });
  const allowSpawnNext =
    !packaged && spawnsLocalBackend(mode) && env.CDS_ELECTRON_SPAWN_NEXT === "1";
  const localSpawnTimeouts = spawnsLocalBackend(mode);

  if (!resolved.ok) {
    return {
      mode,
      serverOrigin: null,
      serverOriginSource: "none",
      configIssue: { kind: resolved.reason, message: resolved.message },
      exeConfigPath: paths.exeConfigPath,
      userDataConfigPath: paths.userDataConfigPath,
      nextDevOrigin: null,
      readinessPath: "/api/health",
      probeTimeoutMs: 5_000,
      readinessTimeoutMs: localSpawnTimeouts ? 120_000 : 8_000,
      readinessPollMs: 500,
      allowSpawnNext: false,
      packaged,
      windowWidth: 1280,
      windowHeight: 800,
    };
  }

  return {
    mode,
    serverOrigin: resolved.origin,
    serverOriginSource: resolved.source,
    configIssue: null,
    exeConfigPath: paths.exeConfigPath,
    userDataConfigPath: paths.userDataConfigPath,
    nextDevOrigin: resolved.origin,
    readinessPath: "/api/health",
    probeTimeoutMs: 5_000,
    readinessTimeoutMs: localSpawnTimeouts ? 120_000 : 8_000,
    readinessPollMs: 500,
    allowSpawnNext,
    packaged,
    windowWidth: 1280,
    windowHeight: 800,
  };
}
