import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { criarConexaoRedis } from "./redis.js";
import { normalizarTelefone } from "./phone.js";
import { SALA_CRM, salaTelefone } from "./avisos.js";

export function iniciarTempoReal(servidorHttp) {
    const pub = criarConexaoRedis();
    const sub = pub.duplicate();
    pub.on("error", (err) => console.error("Tempo real (pub):", err.message));
    sub.on("error", (err) => console.error("Tempo real (sub):", err.message));

    const io = new Server(servidorHttp, { adapter: createAdapter(pub, sub) });

    io.on("connection", (socket) => {
        socket.on("crm:entrar", (responder) => {
            socket.join(SALA_CRM);
            if (typeof responder === "function") responder({ ok: true });
        });

        socket.on("simulador:entrar", (telefone, responder) => {
            const ok = typeof responder === "function" ? responder : () => {};
            const numero = normalizarTelefone(telefone ?? "");
            if (!numero) return ok({ ok: false, erro: "phone inválido" });

            for (const sala of socket.rooms)
                if (sala.startsWith("tel:")) socket.leave(sala);
            socket.join(salaTelefone(numero));
            ok({ ok: true, phone: numero });
        });
    });

    return io;
}
