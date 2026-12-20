/**
 * Backup PostgreSQL pré-migration.
 * Usa pg_dump em formato custom e valida com pg_restore --list.
 * Não restaura, não apaga backups antigos e não coloca senha na linha de comando.
 */
import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
} from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const publicDir = resolve(root, "public");

export function registrarEventoBackup(evento, extra = {}) {
  const destino = process.env.CDS_DB_BACKUP_EVENT_LOG;
  if (!destino) return;
  appendFileSync(
    destino,
    `${JSON.stringify({ evento, em: new Date().toISOString(), ...extra })}\n`,
    "utf8",
  );
}

function executavel(nome) {
  return process.platform === "win32" ? `${nome}.exe` : nome;
}

function candidatosUtilitario(nome, envPath) {
  if (envPath) return [envPath];
  const arquivo = executavel(nome);
  const lista = [];
  if (process.env.CDS_PG_BIN) lista.push(join(process.env.CDS_PG_BIN, arquivo));
  if (process.platform === "win32") {
    for (const versao of [19, 18, 17, 16, 15, 14]) {
      lista.push(join("C:\\Program Files\\PostgreSQL", String(versao), "bin", arquivo));
    }
  }
  lista.push(arquivo);
  return lista;
}

function localizarUtilitario(nome, envPath) {
  for (const candidato of candidatosUtilitario(nome, envPath)) {
    if (candidato === executavel(nome) || candidato === nome) {
      const probe = spawnSync(candidato, ["--version"], {
        encoding: "utf8",
        windowsHide: true,
      });
      if (!probe.error && probe.status === 0) return candidato;
      continue;
    }
    if (existsSync(candidato)) return candidato;
  }
  throw new Error(`${nome} ausente; backup pre-migration recusado.`);
}

function versaoMaior(texto) {
  const match = String(texto || "").match(/(\d+)(?:\.\d+)?/);
  return match ? Number(match[1]) : null;
}

function executarUtilitario(binario, args, env) {
  const usaNode = /\.(mjs|js)$/i.test(binario);
  const result = spawnSync(
    usaNode ? process.execPath : binario,
    usaNode ? [binario, ...args] : args,
    {
      encoding: "utf8",
      windowsHide: true,
      env,
      timeout: 120_000,
    },
  );
  return result;
}

export function diretorioBackupConfigurado() {
  const configurado = process.env.CDS_DB_BACKUP_DIR;
  const diretorio = configurado ? resolve(configurado) : resolve(root, "backups", "db");
  const publico = publicDir.endsWith(sep) ? publicDir : `${publicDir}${sep}`;
  if (diretorio === publicDir || diretorio.startsWith(publico)) {
    throw new Error("Diretorio de backup nao pode ficar em pasta publica da aplicacao.");
  }
  return diretorio;
}

function garantirDiretorioBackup(diretorio) {
  try {
    mkdirSync(diretorio, { recursive: true });
  } catch (error) {
    throw new Error(
      `Falha de permissao no diretorio de backup: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  try {
    const prova = join(diretorio, `.cds-backup-write-${process.pid}`);
    appendFileSync(prova, "ok", "utf8");
    unlinkSync(prova);
  } catch (error) {
    throw new Error(
      `Falha de permissao no diretorio de backup: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

function carimboUtc() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

function caminhoBackupLivre(diretorio, database) {
  for (let tentativa = 0; tentativa < 8; tentativa += 1) {
    const sufixo = tentativa === 0 ? "" : `_${tentativa}`;
    const base = `${database}_pre_migration_${carimboUtc()}${sufixo}`;
    const finalPath = join(diretorio, `${base}.dump`);
    const parcialPath = `${finalPath}.partial`;
    if (!existsSync(finalPath) && !existsSync(parcialPath)) {
      return { finalPath, parcialPath };
    }
  }
  throw new Error("Nao foi possivel gerar nome unico de backup; apply recusado.");
}

function ambienteDump(parsedUrl) {
  const env = { ...process.env };
  const senha = decodeURIComponent(parsedUrl.password || "");
  if (senha) env.PGPASSWORD = senha;
  else delete env.PGPASSWORD;
  return env;
}

function argumentosConexao(parsedUrl, database) {
  const host = parsedUrl.hostname || "127.0.0.1";
  const port = parsedUrl.port || "5432";
  const usuario = decodeURIComponent(parsedUrl.username || "");
  if (!usuario) throw new Error("DATABASE_URL sem usuario; backup recusado.");
  return ["--host", host, "--port", String(port), "--username", usuario, "--dbname", database];
}

export function validarArquivoBackup(arquivo, pgRestore, env = process.env) {
  if (!existsSync(arquivo)) {
    throw new Error("Arquivo de backup nao foi criado.");
  }
  if (arquivo.endsWith(".partial")) {
    throw new Error("Arquivo temporario nao e backup valido.");
  }
  const tamanho = statSync(arquivo).size;
  if (tamanho <= 0) {
    throw new Error("Arquivo de backup vazio; apply recusado.");
  }
  const cabeca = readFileSync(arquivo).subarray(0, 5).toString("utf8");
  if (cabeca !== "PGDMP") {
    throw new Error("Arquivo de backup nao esta no formato customizado do PostgreSQL.");
  }
  const listagem = executarUtilitario(pgRestore, ["--list", arquivo], env);
  if (listagem.error) {
    throw new Error(`pg_restore --list falhou: ${listagem.error.message}`);
  }
  if (listagem.status !== 0) {
    throw new Error("pg_restore --list recusou o backup; apply interrompido.");
  }
  if (!String(listagem.stdout || "").trim()) {
    throw new Error("pg_restore --list nao leu o arquivo de backup.");
  }
  return { tamanho, listagem: "ok" };
}

export async function executarBackupPreMigration({
  identidade,
  confirmDatabase,
  parsedUrl,
  serverVersionNum,
}) {
  if (!identidade?.database) {
    throw new Error("Falha ao identificar o banco conectado.");
  }
  if (confirmDatabase !== identidade.database) {
    throw new Error(
      `Destino do backup (${identidade.database}) nao corresponde ao banco confirmado; apply recusado.`,
    );
  }

  const pgDump = localizarUtilitario("pg_dump", process.env.CDS_PG_DUMP);
  const pgRestore = localizarUtilitario("pg_restore", process.env.CDS_PG_RESTORE);
  const versaoDump = executarUtilitario(pgDump, ["--version"], process.env);
  const versaoRestore = executarUtilitario(pgRestore, ["--version"], process.env);
  const maiorDump = versaoMaior(versaoDump.stdout || versaoDump.stderr);
  const maiorRestore = versaoMaior(versaoRestore.stdout || versaoRestore.stderr);
  const maiorServidor = Math.floor(Number(serverVersionNum || 0) / 10000);
  if (!maiorDump || !maiorRestore) {
    throw new Error("Nao foi possivel identificar a versao de pg_dump/pg_restore.");
  }
  if (maiorDump < maiorServidor || maiorRestore < maiorServidor) {
    throw new Error(
      `Cliente PostgreSQL ${maiorDump}/${maiorRestore} incompativel com o servidor ${maiorServidor}.`,
    );
  }

  const diretorio = diretorioBackupConfigurado();
  garantirDiretorioBackup(diretorio);
  const { finalPath, parcialPath } = caminhoBackupLivre(diretorio, identidade.database);
  if (existsSync(finalPath)) {
    throw new Error("Backup existente nao sera sobrescrito; apply recusado.");
  }

  const env = ambienteDump(parsedUrl);
  const dumpArgs = [
    "--format=custom",
    "--no-owner",
    "--file",
    parcialPath,
    ...argumentosConexao(parsedUrl, identidade.database),
  ];
  registrarEventoBackup("BACKUP_START", {
    database: identidade.database,
    arquivo: parcialPath,
    args: dumpArgs,
  });

  const dump = executarUtilitario(pgDump, dumpArgs, env);
  if (dump.error) {
    throw new Error(`Falha ao executar pg_dump: ${dump.error.message}`);
  }
  if (dump.status !== 0) {
    throw new Error("pg_dump falhou; nenhuma migration foi aplicada.");
  }
  if (!existsSync(parcialPath)) {
    throw new Error("Arquivo de backup nao foi criado.");
  }
  if (statSync(parcialPath).size <= 0) {
    throw new Error("Arquivo de backup vazio; apply recusado.");
  }

  const validacaoParcial = (() => {
    const tamanho = statSync(parcialPath).size;
    const cabeca = readFileSync(parcialPath).subarray(0, 5).toString("utf8");
    if (cabeca !== "PGDMP") {
      throw new Error("Arquivo de backup nao esta no formato customizado do PostgreSQL.");
    }
    const listagem = executarUtilitario(pgRestore, ["--list", parcialPath], env);
    if (listagem.error) {
      throw new Error(`pg_restore --list falhou: ${listagem.error.message}`);
    }
    if (listagem.status !== 0) {
      throw new Error("pg_restore --list recusou o backup; apply interrompido.");
    }
    if (!String(listagem.stdout || "").trim()) {
      throw new Error("pg_restore --list nao leu o arquivo de backup.");
    }
    return { tamanho, listagem: "ok" };
  })();

  if (existsSync(finalPath)) {
    throw new Error("Backup existente nao sera sobrescrito; apply recusado.");
  }
  renameSync(parcialPath, finalPath);
  const validacao = validarArquivoBackup(finalPath, pgRestore, env);
  registrarEventoBackup("BACKUP_VALIDATED", {
    database: identidade.database,
    arquivo: finalPath,
    tamanho: validacao.tamanho,
    pgRestoreList: validacao.listagem,
  });
  console.log(
    `Backup validado: arquivo=${finalPath}; tamanho=${validacao.tamanho}; pg_restore_list=ok.`,
  );
  return { arquivo: finalPath, tamanho: validacaoParcial.tamanho };
}
