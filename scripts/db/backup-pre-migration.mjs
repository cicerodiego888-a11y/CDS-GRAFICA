/**
 * Backup PostgreSQL pré-migration.
 * Usa pg_dump em formato custom e valida com pg_restore --list.
 * Não restaura, não apaga backups antigos e não coloca senha na linha de comando.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  closeSync,
  createReadStream,
  existsSync,
  mkdirSync,
  openSync,
  readSync,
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

function validarListagemBackup(arquivo, pgRestore, env) {
  const listagem = executarUtilitario(pgRestore, ["--list", arquivo], env);
  if (listagem.error) {
    throw new Error(`pg_restore --list falhou: ${listagem.error.message}`);
  }
  if (listagem.status !== 0) {
    throw new Error("pg_restore --list recusou o backup; apply interrompido.");
  }
  const conteudo = String(listagem.stdout || "");
  if (!conteudo.trim()) {
    throw new Error("pg_restore --list nao leu o arquivo de backup.");
  }
  return conteudo;
}

function databaseDoBackup(listagem) {
  const nomes = [...listagem.matchAll(/^;\s*dbname:\s*(.*?)\s*$/gim)]
    .map((match) => match[1].trim())
    .filter(Boolean);
  if (nomes.length !== 1) {
    throw new Error("Identidade de origem ausente ou ambigua no cabecalho do backup.");
  }
  return nomes[0];
}

async function sha256Arquivo(arquivo) {
  const hash = createHash("sha256");
  for await (const bloco of createReadStream(arquivo)) {
    hash.update(bloco);
  }
  return hash.digest("hex");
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

function cabecalhoArquivoBackup(arquivo) {
  const descritor = openSync(arquivo, "r");
  const cabecalho = Buffer.alloc(5);
  let bytesLidos;
  try {
    bytesLidos = readSync(descritor, cabecalho, 0, cabecalho.length, 0);
  } finally {
    closeSync(descritor);
  }
  return cabecalho.subarray(0, bytesLidos).toString("utf8");
}

function validarArquivoBackupDetalhado(arquivo, pgRestore, env = process.env) {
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
  const cabeca = cabecalhoArquivoBackup(arquivo);
  if (cabeca !== "PGDMP") {
    throw new Error("Arquivo de backup nao esta no formato customizado do PostgreSQL.");
  }
  const conteudo = validarListagemBackup(arquivo, pgRestore, env);
  return { tamanho, listagem: "ok", conteudo };
}

export function validarArquivoBackup(arquivo, pgRestore, env = process.env) {
  const { tamanho, listagem } = validarArquivoBackupDetalhado(arquivo, pgRestore, env);
  return { tamanho, listagem };
}

export async function validarBackupPreMigrationExistente({
  arquivo,
  sha256Esperado,
  bancoDestino,
  serverVersionNum,
  env = process.env,
}) {
  if (typeof arquivo !== "string" || arquivo.trim() === "") {
    throw new Error("Caminho do backup preexistente ausente.");
  }
  if (!/^[a-f0-9]{64}$/i.test(sha256Esperado || "")) {
    throw new Error("SHA-256 esperado do backup preexistente invalido.");
  }
  if (!bancoDestino) {
    throw new Error("Banco de destino ausente para validar o backup preexistente.");
  }
  const caminho = resolve(arquivo);
  if (!existsSync(caminho)) {
    throw new Error("Arquivo de backup preexistente nao existe; reutilizacao recusada.");
  }
  const sha256Antes = (await sha256Arquivo(caminho)).toUpperCase();
  if (sha256Antes !== sha256Esperado.toUpperCase()) {
    throw new Error("SHA-256 do backup preexistente diverge do esperado; reutilizacao recusada.");
  }

  const pgRestore = localizarUtilitario("pg_restore", env.CDS_PG_RESTORE);
  const versaoRestore = executarUtilitario(pgRestore, ["--version"], env);
  const maiorRestore = versaoMaior(versaoRestore.stdout || versaoRestore.stderr);
  const maiorServidor = Math.floor(Number(serverVersionNum || 0) / 10000);
  if (versaoRestore.error || versaoRestore.status !== 0 || !maiorRestore) {
    throw new Error("Nao foi possivel identificar a versao de pg_restore.");
  }
  if (maiorRestore < maiorServidor) {
    throw new Error(
      `Cliente pg_restore ${maiorRestore} incompativel com o servidor ${maiorServidor}.`,
    );
  }

  const validacao = validarArquivoBackupDetalhado(caminho, pgRestore, env);
  const bancoOrigem = databaseDoBackup(validacao.conteudo);
  if (bancoOrigem !== bancoDestino) {
    throw new Error(
      `Banco de origem do backup (${bancoOrigem}) diverge do banco de destino autorizado; reutilizacao recusada.`,
    );
  }
  const sha256Depois = (await sha256Arquivo(caminho)).toUpperCase();
  if (sha256Depois !== sha256Antes) {
    throw new Error("Arquivo de backup mudou durante a validacao; reutilizacao recusada.");
  }
  return {
    arquivo: caminho,
    tamanho: validacao.tamanho,
    listagem: validacao.listagem,
    bancoOrigem,
    sha256: sha256Depois,
  };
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
    const cabeca = cabecalhoArquivoBackup(parcialPath);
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
