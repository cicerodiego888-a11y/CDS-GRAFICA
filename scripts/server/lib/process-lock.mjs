import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  unlinkSync,
  openSync,
  closeSync,
  constants,
  existsSync,
  statSync,
} from "node:fs";
import path from "node:path";

const ORPHAN_LOCK_GRACE_MS = 2_000;

export function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: processo existe, mas sem permissão de sinalizar — tratar como vivo.
    return Boolean(error && error.code === "EPERM");
  }
}

function readPidFile(pidPath) {
  try {
    const pid = Number.parseInt(readFileSync(pidPath, "utf8").trim(), 10);
    return Number.isInteger(pid) ? pid : null;
  } catch {
    return null;
  }
}

function conflict(message, pid) {
  const error = new Error(message);
  error.code = "EALREADY";
  if (pid != null) error.pid = pid;
  return error;
}

/**
 * Remove lock/pid somente quando comprovadamente órfãos (PID morto, ou lock antigo sem PID).
 * Nunca remove lock de instância ativa.
 */
export function reclaimOrphanLock(runtimeDirectory, lockName = "cds-grafica-next.lock") {
  const lockPath = path.join(runtimeDirectory, lockName);
  const pidPath = path.join(runtimeDirectory, "cds-grafica-next.pid");
  const recordedPid = readPidFile(pidPath);

  if (recordedPid != null && isPidAlive(recordedPid)) {
    throw conflict(`Lock ativo (pid=${recordedPid}).`, recordedPid);
  }

  if (recordedPid == null && existsSync(lockPath)) {
    let age = Number.POSITIVE_INFINITY;
    try {
      age = Date.now() - statSync(lockPath).mtimeMs;
    } catch {
      age = Number.POSITIVE_INFINITY;
    }
    if (age < ORPHAN_LOCK_GRACE_MS) {
      throw conflict("Lock em aquisição por outra instância.");
    }
  }

  try { unlinkSync(lockPath); } catch { /* ignore */ }
  try { unlinkSync(pidPath); } catch { /* ignore */ }
  return { reclaimed: true, previousPid: recordedPid };
}

/**
 * Lock exclusivo por arquivo PID + create exclusivo para evitar processos duplicados.
 */
export function acquireProcessLock(runtimeDirectory, lockName = "cds-grafica-next.lock") {
  mkdirSync(runtimeDirectory, { recursive: true });
  const lockPath = path.join(runtimeDirectory, lockName);
  const pidPath = path.join(runtimeDirectory, "cds-grafica-next.pid");

  const existingPid = readPidFile(pidPath);
  if (existingPid != null && isPidAlive(existingPid)) {
    throw conflict(`Instância já em execução (pid=${existingPid}).`, existingPid);
  }

  let fd;
  try {
    fd = openSync(lockPath, constants.O_CREAT | constants.O_EXCL | constants.O_RDWR);
  } catch (error) {
    if (error && error.code === "EEXIST") {
      reclaimOrphanLock(runtimeDirectory, lockName);
      try {
        fd = openSync(lockPath, constants.O_CREAT | constants.O_EXCL | constants.O_RDWR);
      } catch (retryError) {
        if (retryError && retryError.code === "EEXIST") {
          const pid = readPidFile(pidPath);
          throw conflict(
            pid != null && isPidAlive(pid)
              ? `Lock ativo (pid=${pid}).`
              : "Lock adquirido por outra instância.",
            pid,
          );
        }
        throw retryError;
      }
    } else {
      throw error;
    }
  }

  // Grava PID imediatamente após obter o lock para reduzir janela de corrida.
  writeFileSync(pidPath, String(process.pid), "utf8");
  writeFileSync(fd, `pid=${process.pid}\n`, "utf8");

  let released = false;
  function release() {
    if (released) return;
    released = true;
    try { closeSync(fd); } catch { /* ignore */ }
    try { unlinkSync(lockPath); } catch { /* ignore */ }
    try {
      const current = readPidFile(pidPath);
      if (current === process.pid) unlinkSync(pidPath);
    } catch { /* ignore */ }
  }

  return { lockPath, pidPath, release };
}

export function readManagedPid(runtimeDirectory) {
  const pidPath = path.join(runtimeDirectory, "cds-grafica-next.pid");
  return readPidFile(pidPath);
}
