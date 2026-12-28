import { useEffect, useState } from "react";

const CHAVE_TEMA = "crm:tema";

function lerTema() {
    try {
        const salvo = localStorage.getItem(CHAVE_TEMA);
        if (salvo === "light" || salvo === "dark") return salvo;
    } catch {
        // sem armazenamento: vale a preferência do sistema
    }
    return window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
}

// O HeroUI lê o tema na tag <html>
export function useTema() {
    const [tema, setTema] = useState(lerTema);

    useEffect(() => {
        const html = document.documentElement;
        html.classList.remove("light", "dark");
        html.classList.add(tema);
        html.dataset.theme = tema;
    }, [tema]);

    function trocarTema() {
        const novo = tema === "dark" ? "light" : "dark";
        setTema(novo);
        try {
            localStorage.setItem(CHAVE_TEMA, novo);
        } catch {
            // vale só até recarregar
        }
    }

    return [tema, trocarTema];
}

export function useTelaLarga(consulta) {
    const [larga, setLarga] = useState(() => window.matchMedia(consulta).matches);
    useEffect(() => {
        const midia = window.matchMedia(consulta);
        const mudou = () => setLarga(midia.matches);
        midia.addEventListener("change", mudou);
        return () => midia.removeEventListener("change", mudou);
    }, [consulta]);
    return larga;
}
