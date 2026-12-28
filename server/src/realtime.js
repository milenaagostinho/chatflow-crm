import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { criarConexaoRedis } from "./redis.js";
import { normalizarTelefone } from "./phone.js";
import { SALA_CRM, salaTelefone, salaUsuario } from "./avisos.js";
import { usuarioDaSessao } from "./acesso.js";

const SALA_SIMULADORES = "simuladores";
const ESPERA_SAIDA_MS = 2000; // recarregar a página não conta como sair

export function iniciarTempoReal(servidorHttp) {
    const pub = criarConexaoRedis();
    const sub = pub.duplicate();
    pub.on("error", (err) => console.error("Tempo real (pub):", err.message));
    sub.on("error", (err) => console.error("Tempo real (sub):", err.message));

    const io = new Server(servidorHttp, { adapter: createAdapter(pub, sub) });

    // A empresa está online se há algum CRM aberto, em qualquer uma das APIs
    async function empresaOnline() {
        try {
            return (await io.in(SALA_CRM).fetchSockets()).length > 0;
        } catch (err) {
            console.error("Tempo real (presença):", err.message);
            return false;
        }
    }

    async function avisarPresenca() {
        const online = await empresaOnline();
        io.to(SALA_SIMULADORES).emit("empresa:presenca", { online });
    }

    // O cliente está online se o chat dele está aberto em alguma aba
    async function avisarPresencaDoCliente(telefone) {
        try {
            const abertos = await io.in(salaTelefone(telefone)).fetchSockets();
            io.to(SALA_CRM).emit("cliente:presenca", {
                telefone,
                online: abertos.length > 0,
            });
        } catch (err) {
            console.error("Tempo real (presença):", err.message);
        }
    }

    async function clientesOnline() {
        try {
            const abertos = await io.in(SALA_SIMULADORES).fetchSockets();
            return [...new Set(abertos.map((s) => s.data.telefone))];
        } catch (err) {
            console.error("Tempo real (presença):", err.message);
            return [];
        }
    }

    io.on("connection", (socket) => {
        // As mensagens dos clientes só chegam a quem fez login
        socket.on("crm:entrar", async (responder) => {
            const ok = typeof responder === "function" ? responder : () => {};
            const usuario = await usuarioDaSessao(
                socket.handshake.headers.cookie,
            ).catch(() => undefined);
            if (!usuario) return ok({ ok: false, semSessao: usuario === null });
            if (!socket.rooms.has(SALA_CRM)) {
                socket.join([SALA_CRM, salaUsuario(usuario.id)]);
                socket.on("disconnect", () =>
                    setTimeout(avisarPresenca, ESPERA_SAIDA_MS),
                );
                avisarPresenca();
            }
            ok({ ok: true, clientesOnline: await clientesOnline() });
        });

        // Só repassa: "digitando" não é guardado em lugar nenhum
        socket.on("crm:digitando", (dados) => {
            if (!socket.rooms.has(SALA_CRM)) return;
            const numero = normalizarTelefone(dados?.telefone ?? "");
            if (numero)
                io.to(salaTelefone(numero)).emit("empresa:digitando", {
                    digitando: dados.digitando === true,
                });
        });

        // O número vem da conexão, não da mensagem: ninguém digita em nome de outro
        socket.on("simulador:digitando", (dados) => {
            const { telefone } = socket.data;
            if (telefone)
                io.to(SALA_CRM).emit("cliente:digitando", {
                    telefone,
                    digitando: dados?.digitando === true,
                });
        });

        socket.on("simulador:entrar", async (telefone, responder) => {
            const ok = typeof responder === "function" ? responder : () => {};
            const numero = normalizarTelefone(telefone ?? "");
            if (!numero) return ok({ ok: false, erro: "phone inválido" });

            for (const sala of socket.rooms)
                if (sala.startsWith("tel:")) socket.leave(sala);
            const anterior = socket.data.telefone;
            socket.data.telefone = numero;
            socket.join([salaTelefone(numero), SALA_SIMULADORES]);
            if (!anterior)
                socket.on("disconnect", () =>
                    setTimeout(
                        () => avisarPresencaDoCliente(socket.data.telefone),
                        ESPERA_SAIDA_MS,
                    ),
                );
            else if (anterior !== numero) avisarPresencaDoCliente(anterior);
            avisarPresencaDoCliente(numero);
            ok({
                ok: true,
                phone: numero,
                empresaOnline: await empresaOnline(),
            });
        });
    });

    return io;
}
