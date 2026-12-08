const stubUrl = new URL("./empty-module.mjs", import.meta.url).href;

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "server-only") {
    return { shortCircuit: true, url: stubUrl };
  }
  return nextResolve(specifier, context);
}
