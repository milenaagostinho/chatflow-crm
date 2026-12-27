import { io } from "socket.io-client";

const [quem = "crm", telefone] = process.argv.slice(2);
const url = `http://localhost:${process.env.PORT || 3001}`;
const socket = io(url);

socket.on("connect", () => {
    if (quem === "crm") {
        socket.emit("crm:entrar", () =>
            console.log(`Ouvindo como CRM em ${url}`),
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
