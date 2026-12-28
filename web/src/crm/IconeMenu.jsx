// Ícones do menu lateral, separados em partes para cada um ter a sua animação (menu.css)
import "./menu.css";

const PARTES = {
    conversas: (
        <>
            <path d="M4 5h16v11H9l-5 4V5Z" />
            <path className="ponto" d="M8.5 10.5v.01" />
            <path className="ponto" d="M12 10.5v.01" />
            <path className="ponto" d="M15.5 10.5v.01" />
        </>
    ),
    contatos: (
        <>
            <g className="frente">
                <path d="M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z" />
                <path d="M2.5 19.5c.5-3.5 3-5.5 6.5-5.5s6 2 6.5 5.5" />
            </g>
            <path
                className="fundo"
                d="M16 5a3.2 3.2 0 0 1 0 6.2M18 14.3c2 .7 3.2 2.5 3.5 5.2"
            />
        </>
    ),
    atendentes: (
        <>
            <g className="frente">
                <path d="M12 12a3.8 3.8 0 1 0 0-7.6 3.8 3.8 0 0 0 0 7.6Z" />
                <path d="M4.5 20c.6-3.6 3.4-5.5 7.5-5.5s6.9 1.9 7.5 5.5" />
            </g>
            <path className="fone" d="M6 9a6 6 0 0 1 12 0M6 8v2.5M18 8v2.5" />
        </>
    ),
    funil: (
        <>
            <path className="coluna" d="M4 4h4v16H4z" />
            <path className="coluna" d="M10 4h4v11h-4z" />
            <path className="coluna" d="M16 4h4v7h-4z" />
        </>
    ),
    tarefas: (
        <>
            <path d="M4 4h16v16H4z" />
            <path className="visto" pathLength="1" d="m8 12 3 3 5.5-6" />
        </>
    ),
    painel: (
        <>
            <path d="M21 20H3" />
            <path className="barra" d="M5.5 20v-9" />
            <path className="barra" d="M12 20V4" />
            <path className="barra" d="M18.5 20v-7" />
        </>
    ),
    sol: (
        <>
            <path d="M12 16.2a4.2 4.2 0 1 0 0-8.4 4.2 4.2 0 0 0 0 8.4Z" />
            <path
                className="raios"
                d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"
            />
        </>
    ),
    lua: (
        <path
            className="lua"
            d="M20 14.3A8.3 8.3 0 0 1 9.7 4a8.3 8.3 0 1 0 10.3 10.3Z"
        />
    ),
};

export function IconeMenu({ nome }) {
    return (
        <svg
            className="icone icone-menu"
            viewBox="0 0 24 24"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
        >
            {PARTES[nome]}
        </svg>
    );
}
