/**
 * Tipos públicos do motor de segredos fiscais.
 * Seguro para import type em Server Components / tipagem de UI.
 * Não contém rotinas criptográficas nem acesso a chave mestra.
 */

export type FiscalSecretEnvelope = {
  version: 1;
  algorithm: "AES-256-GCM";
  iv: string;
  tag: string;
  ciphertext: string;
};

export type FiscalSecretReadiness =
  | { status: "preparado"; reason: null }
  | {
    status: "indisponivel";
    reason: "chave_externa_ausente" | "chave_externa_invalida" | "armazenamento_privado_indisponivel";
  };

export type FiscalCscPublicStatusCode =
  | "nao_cadastrado"
  | "cadastrado"
  | "validado"
  | "erro"
  | "pendente_validacao";

export type CscPublicStatus = {
  ambiente: "homologacao" | "producao";
  cadastrado: boolean;
  status: FiscalCscPublicStatusCode;
  motivo: string | null;
  identifierMasked: string | null;
  atualizadoEm: string | null;
  atualizadoPor: number | null;
};

export type CertificadoPublicStatusCode =
  | "nao_configurado"
  | "aguardando_validacao"
  | "validado"
  | "expirado"
  | "invalido"
  | "erro_armazenamento"
  | "infraestrutura_indisponivel";

export type CertificadoPublicStatus = {
  configurado: boolean;
  status: CertificadoPublicStatusCode;
  motivo: string | null;
  titular: string | null;
  cnpjMascarado: string | null;
  validoDesde: string | null;
  validoAte: string | null;
  atualizadoEm: string | null;
};
