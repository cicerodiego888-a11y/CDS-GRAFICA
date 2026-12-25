const resposta = await fetch("http://127.0.0.1:3000/api/health");
const corpo = await resposta.json().catch(() => null);
console.log(JSON.stringify({ status: resposta.status, corpo }, null, 2));
