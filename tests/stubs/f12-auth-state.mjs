let currentSession = null;

export function setF12TestSession(session) {
  currentSession = session;
}

export async function getSessao() {
  return currentSession;
}

export function temPermissao(sessao, permissao) {
  return sessao?.usuario?.permissoes?.includes(permissao) ?? false;
}
