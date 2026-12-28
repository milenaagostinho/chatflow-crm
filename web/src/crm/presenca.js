// Quais clientes estão online e quais estão digitando, pelo telefone
import { useCallback, useRef, useState } from "react";

const SOME_SOZINHO_MS = 6000; // se o aviso de parada se perder

function mudar(definir, telefone, valor) {
    definir((atuais) => {
        if (atuais.has(telefone) === valor) return atuais;
        const novos = new Set(atuais);
        if (valor) novos.add(telefone);
        else novos.delete(telefone);
        return novos;
    });
}

export function usePresenca() {
    const [online, setOnline] = useState(() => new Set());
    const [digitando, setDigitando] = useState(() => new Set());
    const prazos = useRef(new Map());

    const ouvirClientes = useCallback((socket) => {
        function mostrarDigitando(telefone, valor) {
            clearTimeout(prazos.current.get(telefone));
            prazos.current.delete(telefone);
            mudar(setDigitando, telefone, valor);
            if (valor)
                prazos.current.set(
                    telefone,
                    setTimeout(
                        () => mostrarDigitando(telefone, false),
                        SOME_SOZINHO_MS,
                    ),
                );
        }

        socket.on("cliente:presenca", ({ telefone, online }) => {
            mudar(setOnline, telefone, online);
            if (!online) mostrarDigitando(telefone, false);
        });
        socket.on("cliente:digitando", ({ telefone, digitando }) =>
            mostrarDigitando(telefone, digitando),
        );
        socket.on("mensagem:nova", ({ mensagem, contato }) => {
            if (mensagem.direction === "in")
                mostrarDigitando(contato.phone, false);
        });
        // Sem conexão não dá para saber quem está online
        socket.on("disconnect", () => {
            setOnline(new Set());
            for (const telefone of prazos.current.keys())
                mostrarDigitando(telefone, false);
        });
    }, []);

    // Ao entrar, o servidor manda a lista de quem já estava online
    const receberOnline = useCallback(
        (telefones) => setOnline(new Set(telefones)),
        [],
    );

    return { online, digitando, ouvirClientes, receberOnline };
}
