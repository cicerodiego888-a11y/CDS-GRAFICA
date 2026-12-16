import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { envSemChaveFiscal } from "./lib/env-sem-chave-fiscal.mjs";

/**
 * Empacota a estação Windows (electron-builder) a partir de um staging thin-client
 * fora do workspace pnpm, para o coletor de módulos não herdar Next/pg do monorepo.
 * Não instala serviço, não embute servidor, não copia .env nem credenciais.
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const outDir = path.join(root, "release", "station");
const localStageMirror = path.join(root, "release", "station-app");

const compile = spawnSync(process.execPath, [path.join(root, "scripts", "electron-compile.mjs")], {
  cwd: root,
  stdio: "inherit",
  env: envSemChaveFiscal(),
});

if (compile.status !== 0) {
  process.exit(compile.status ?? 1);
}

const rootPkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
const electronVersion = String(rootPkg.devDependencies?.electron ?? "37.2.6").replace(/^[^\d]*/, "");
const electronPackageDir = path.dirname(require.resolve("electron/package.json"));
const electronDist = path.join(electronPackageDir, "dist");

const stageDir = mkdtempSync(path.join(os.tmpdir(), "cds-grafica-station-"));
mkdirSync(path.join(stageDir, "dist-electron"), { recursive: true });
mkdirSync(path.join(stageDir, "electron"), { recursive: true });

const stagePkg = {
  name: "cds-grafica-estacao",
  version: rootPkg.version,
  private: true,
  description: "CDS Grafica — estação Electron thin-client",
  author: rootPkg.author ?? "CDS Sistemas",
  main: "dist-electron/main.js",
  dependencies: {},
  devDependencies: {},
};

try {
  writeFileSync(path.join(stageDir, "package.json"), `${JSON.stringify(stagePkg, null, 2)}\n`, "utf8");
  cpSync(path.join(root, "dist-electron"), path.join(stageDir, "dist-electron"), { recursive: true });
  cpSync(path.join(root, "electron", "offline.html"), path.join(stageDir, "electron", "offline.html"));
  cpSync(path.join(root, "electron", "configure.html"), path.join(stageDir, "electron", "configure.html"));

  // Espelho local para auditoria (não usado pelo builder como projectDir).
  rmSync(localStageMirror, { recursive: true, force: true });
  mkdirSync(localStageMirror, { recursive: true });
  cpSync(stageDir, localStageMirror, { recursive: true });

  const builderConfig = {
    appId: "br.com.cdssistemas.cds-grafica.station",
    productName: "CDS Grafica Estacao",
    copyright: "Copyright © CDS Sistemas",
    artifactName: "${productName}-${version}-${os}-${arch}.${ext}",
    electronVersion,
    electronDist,
    directories: {
      app: stageDir,
      output: outDir,
      buildResources: path.join(root, "build", "electron"),
    },
    files: [
      "package.json",
      "dist-electron/**/*",
      "!dist-electron/**/*.map",
      "electron/offline.html",
      "electron/configure.html",
    ],
    asar: true,
    npmRebuild: false,
    nodeGypRebuild: false,
    win: {
      target: [
        { target: "nsis", arch: ["x64"] },
        { target: "dir", arch: ["x64"] },
      ],
      forceCodeSigning: false,
      signAndEditExecutable: false,
    },
    nsis: {
      oneClick: false,
      perMachine: false,
      allowToChangeInstallationDirectory: true,
      createDesktopShortcut: true,
      createStartMenuShortcut: true,
      shortcutName: "CDS Grafica",
      uninstallDisplayName: "CDS Grafica Estacao",
      deleteAppDataOnUninstall: false,
    },
    publish: null,
  };

  const configPath = path.join(root, "release", "electron-builder.station.json");
  mkdirSync(path.join(root, "release"), { recursive: true });
  writeFileSync(configPath, `${JSON.stringify(builderConfig, null, 2)}\n`, "utf8");

  const builderCli = require.resolve("electron-builder/cli.js");
  const pack = spawnSync(
    process.execPath,
    [builderCli, "--win", "--x64", "--project", stageDir, "--config", configPath],
    {
      cwd: stageDir,
      stdio: "inherit",
      env: {
        ...envSemChaveFiscal(),
        CSC_IDENTITY_AUTO_DISCOVERY: "false",
      },
    },
  );

  if (pack.status !== 0) {
    process.exit(pack.status ?? 1);
  }

  console.log(`electron:pack ok → ${outDir}`);
} finally {
  rmSync(stageDir, { recursive: true, force: true });
}
