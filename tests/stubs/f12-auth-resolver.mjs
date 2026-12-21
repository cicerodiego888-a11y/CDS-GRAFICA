import { existsSync, statSync } from "node:fs";
import { dirname, resolve as pathResolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = pathResolve(dirname(fileURLToPath(import.meta.url)), "../..");
const authUrl = new URL("./f12-auth-state.mjs", import.meta.url).href;
const stubUrl = new URL("./empty-module.mjs", import.meta.url).href;

function resolverArquivo(base) {
  const candidatos = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.mjs`,
    `${base}.js`,
    pathResolve(base, "index.ts"),
  ];
  for (const candidato of candidatos) {
    if (existsSync(candidato) && statSync(candidato).isFile()) {
      return pathToFileURL(candidato).href;
    }
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "@/lib/auth") {
    return {
      shortCircuit: true,
      url: authUrl,
    };
  }
  if (specifier === "server-only") {
    return { shortCircuit: true, url: stubUrl };
  }
  if (specifier.startsWith("@/")) {
    const url = resolverArquivo(pathResolve(root, "src", specifier.slice(2)));
    if (url) return { shortCircuit: true, url };
  }
  return nextResolve(specifier, context);
}
