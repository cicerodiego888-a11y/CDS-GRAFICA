const estado = {
  token: null,
};

export function definirTokenSessaoTeste(token) {
  estado.token = token;
}

export async function cookies() {
  return {
    get(name) {
      if (name === "cds_sessao" && estado.token) return { name, value: estado.token };
      return undefined;
    },
    set() {},
    delete() {},
  };
}

export async function headers() {
  return new Headers();
}
