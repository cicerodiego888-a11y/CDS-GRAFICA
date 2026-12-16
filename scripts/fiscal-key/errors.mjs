export function criarErro(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}
