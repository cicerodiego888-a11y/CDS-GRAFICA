import { existsSync, statSync } from "node:fs";
import { dirname, resolve as pathResolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = pathResolve(dirname(fileURLToPath(import.meta.url)), "../..");
const stubUrl = new URL("./empty-module.mjs", import.meta.url).href;
const headersUrl = new URL("./next-headers-mock.mjs", import.meta.url).href;

function resolverArquivo(base) {
  const candidatos = [base, `${base}.ts`, `${base}.tsx`, `${base}.mjs`, `${base}.js`, pathResolve(base, "index.ts")];
  for (const candidato of candidatos) {
    if (existsSync(candidato) && statSync(candidato).isFile()) {
      return pathToFileURL(candidato).href;
    }
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "server-only") {
    return { shortCircuit: true, url: stubUrl };
  }
  if (specifier === "next/headers" || specifier.startsWith("next/headers")) {
    return { shortCircuit: true, url: headersUrl };
  }
  if (specifier === "next/navigation") {
    return nextResolve("next/navigation.js", context);
  }
  if (specifier.startsWith("@/")) {
    const url = resolverArquivo(pathResolve(root, "src", specifier.slice(2)));
    if (url) return { shortCircuit: true, url };
  }
  return nextResolve(specifier, context);
}
