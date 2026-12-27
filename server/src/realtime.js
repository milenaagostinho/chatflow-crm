import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { criarConexaoRedis } from "./redis.js";
import { normalizarTelefone } from "./phone.js";
import { SALA_CRM, salaTelefone } from "./avisos.js";

const SALA_SIMULADORES = "simuladores";
const ESPERA_SAIDA_MS = 2000; // recarregar o CRM não conta como sair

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

    io.on("connection", (socket) => {
        socket.on("crm:entrar", (responder) => {
            if (!socket.rooms.has(SALA_CRM)) {
                socket.join(SALA_CRM);
                socket.on("disconnect", () =>
                    setTimeout(avisarPresenca, ESPERA_SAIDA_MS),
                );
                avisarPresenca();
            }
            if (typeof responder === "function") responder({ ok: true });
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

        socket.on("simulador:entrar", async (telefone, responder) => {
            const ok = typeof responder === "function" ? responder : () => {};
            const numero = normalizarTelefone(telefone ?? "");
            if (!numero) return ok({ ok: false, erro: "phone inválido" });

            for (const sala of socket.rooms)
                if (sala.startsWith("tel:")) socket.leave(sala);
            socket.join([salaTelefone(numero), SALA_SIMULADORES]);
            ok({
                ok: true,
                phone: numero,
                empresaOnline: await empresaOnline(),
            });
        });
    });

    return io;
}
