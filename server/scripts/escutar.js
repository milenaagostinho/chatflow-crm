import { io } from "socket.io-client";

const [quem = "crm", telefone] = process.argv.slice(2);
const url = `http://localhost:${process.env.PORT || 3001}`;
// O CRM exige login: SESSAO é o valor do cookie "sessao" (navegador > Inspecionar > Aplicativo > Cookies)
const { SESSAO = "" } = process.env;
const socket = io(url, { extraHeaders: { cookie: `sessao=${SESSAO}` } });

socket.on("connect", () => {
    if (quem === "crm") {
        socket.emit("crm:entrar", ({ ok }) =>
            console.log(
                ok ? `Ouvindo como CRM em ${url}` : "Erro: SESSAO inválida",
            ),
        );
    } else {
        socket.emit("simulador:entrar", telefone, (r) =>
            console.log(
                r.ok
                    ? `Ouvindo o celular ${r.phone} em ${url}`
                    : `Erro: ${r.erro}`,
            ),
        );
    }
});
socket.on("disconnect", () => console.log("Conexão caiu, tentando de novo..."));

socket.onAny((evento, dados) => {
    console.log(`\n📩 ${evento}`);
    console.log(JSON.stringify(dados, null, 2));
});
