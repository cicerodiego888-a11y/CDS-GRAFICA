/**
 * Probe de disponibilidade do Next.js central.
 * Distingue servidor inalcançável (rede) de health degradado (ex.: banco).
 */

export type ServerAvailability =
  | {
      kind: "online";
      origin: string;
      httpStatus: number;
      message: string;
    }
  | {
      kind: "reachable_degraded";
      origin: string;
      httpStatus: number;
      message: string;
    }
  | {
      kind: "unreachable";
      origin: string;
      message: string;
      cause: string;
    };

export type ProbeOptions = {
  origin: string;
  readinessPath: string;
  timeoutMs: number;
};

export async function probeServerAvailability(options: ProbeOptions): Promise<ServerAvailability> {
  const { origin, readinessPath, timeoutMs } = options;
  const url = new URL(readinessPath, origin).toString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      redirect: "manual",
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });

    let bodyOk: boolean | null = null;
    try {
      const json = (await response.json()) as { ok?: unknown };
      bodyOk = json?.ok === true;
    } catch {
      bodyOk = null;
    }

    if (response.ok && bodyOk === true) {
      return {
        kind: "online",
        origin,
        httpStatus: response.status,
        message: "Servidor CDS Gráfica disponível.",
      };
    }

    // Qualquer resposta HTTP prova que o Next está alcançável.
    // 5xx / ok:false tipicamente indica problema de banco ou dependência — não de rede.
    return {
      kind: "reachable_degraded",
      origin,
      httpStatus: response.status,
      message:
        "O servidor Next.js respondeu, mas o health indica problema interno"
        + (bodyOk === false ? " (possivelmente o banco de dados)." : ".")
        + " A estação ainda pode abrir a aplicação; isso não é falha de rede.",
    };
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    const aborted = error instanceof Error && error.name === "AbortError";
    return {
      kind: "unreachable",
      origin,
      cause,
      message: aborted
        ? `Servidor inacessível em ${origin}: tempo esgotado na verificação.`
        : `Servidor inacessível em ${origin}: ${cause}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function canLoadApplication(availability: ServerAvailability): boolean {
  return availability.kind === "online" || availability.kind === "reachable_degraded";
}
