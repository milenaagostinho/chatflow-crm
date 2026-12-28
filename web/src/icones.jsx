// Ícones em SVG, na cor do texto ao redor
const LINHAS = {
    emoji: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM8 14c1 1.7 2.3 2.5 4 2.5s3-.8 4-2.5M9 9.5v.01M15 9.5v.01",
    clipe: "m20 11-8.2 8.2a5 5 0 0 1-7-7l8.7-8.7a3.4 3.4 0 0 1 4.8 4.8l-8.7 8.7a1.7 1.7 0 0 1-2.4-2.4l7.8-7.9",
    camera: "M4 8h3.5L9 5.5h6L16.5 8H20a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1ZM12 16.5a3.3 3.3 0 1 0 0-6.6 3.3 3.3 0 0 0 0 6.6Z",
    relogio: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5.3l3 1.7",
    check: "m5 12.5 4.5 4.5L19 7",
    checks: "m1.5 12.5 4.5 4.5L15.5 7M11 16l1 1L21.5 7",
    mais: "M12 4.5v15M4.5 12h15",
    voltar: "M15 5l-7 7 7 7",
    fechar: "M6 6l12 12M18 6 6 18",
    sino: "M12 4a5.5 5.5 0 0 0-5.5 5.5c0 4.5-2 6-2 7h15c0-1-2-2.5-2-7A5.5 5.5 0 0 0 12 4ZM12 2.5V4M9.8 19.5a2.3 2.3 0 0 0 4.4 0",
    repassar: "M10 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM3 19.5c.6-3.5 3.3-5.5 7-5.5M14 17h7M18 14l3 3-3 3",
    cadeado: "M5.5 10.5h13V20h-13zM8 10.5V7.5a4 4 0 0 1 8 0v3M12 14.5v2",
    olho: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
    olhoFechado: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM4 4l16 16",
    lapis: "M4.5 19.5l.8-4L16 4.8a1.7 1.7 0 0 1 2.4 0l.8.8a1.7 1.7 0 0 1 0 2.4L8.5 18.7l-4 .8ZM14 6.8l3.2 3.2",
    sair: "M10 4H5v16h5M9.5 12H20M16 8l4 4-4 4",
    lixeira: "M4.5 6.8h15M9.2 6.5V5.3c0-.9.7-1.6 1.6-1.6h2.4c.9 0 1.6.7 1.6 1.6v1.2M6.3 7l.8 11.3c.1 1.1 1 2 2.1 2h5.6c1.1 0 2-.9 2.1-2L17.7 7M10.2 10.8l.3 5.7M13.8 10.8l-.3 5.7",
    foto: "M4 5h16v14H4zM4 16l4.5-4.5 4 4 2.5-2.5 5 5M15.5 9.5v.01",
    arquivo: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 15.5h6",
    baixar: "M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14",
    lua: "M20 14.3A8.3 8.3 0 0 1 9.7 4a8.3 8.3 0 1 0 10.3 10.3Z",
    sol: "M12 16.2a4.2 4.2 0 1 0 0-8.4 4.2 4.2 0 0 0 0 8.4ZM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4",
    loja: "M4 9.5 5.5 4h13L20 9.5M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M5.5 12.5V20h13v-7.5M10 20v-4.5h4V20",
    estrela: "m12 3.8 2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8L12 3.8Z",
    pontos: "M12 5v.01M12 12v.01M12 19v.01",
    copiar: "M9 9h11v11H9zM5 15H4V4h11v1",
    info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v5.5M12 7.7v.01",
    arquivar: "M3.5 4.5h17v4h-17zM5 8.5V20h14V8.5M9.5 12.5h5",
    desarquivar: "M3.5 4.5h17v4h-17zM5 8.5V20h14V8.5M12 17v-5M9.5 14.2l2.5-2.5 2.5 2.5",
    robo: "M12 3.5 13.7 9l5.3 1.7-5.3 1.8L12 18l-1.7-5.5L5 10.7 10.3 9 12 3.5ZM18.5 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7.7-2Z",
    ficha: "M4 5h16v14H4zM8.5 12a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6ZM5.8 15.8c.4-1.5 1.4-2.2 2.7-2.2s2.3.7 2.7 2.2M14.5 9.5H17M14.5 13H17",
    alerta: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7.5v5.5M12 16.3v.01",
    conversas: "M4 5h16v11H9l-5 4V5Z",
    contatos: "M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 19.5c.5-3.5 3-5.5 6.5-5.5s6 2 6.5 5.5M16 5a3.2 3.2 0 0 1 0 6.2M18 14.3c2 .7 3.2 2.5 3.5 5.2",
    funil: "M4 4h4v16H4zM10 4h4v11h-4zM16 4h4v7h-4z",
    tarefas: "M4 4h16v16H4zM8 12l3 3 5.5-6",
    painel: "M4 20V11M10 20V4M16 20v-7M21 20H3",
};
const CHEIOS = {
    alfinete: "M8 3h8v2l-1.2 1v5l3 3v1.8h-4.9V21L12 22.2 11.1 21v-5.2H6.2V14l3-3V6L8 5V3Z",
    favorita: "m12 3.8 2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8L12 3.8Z",
    tocar: "M7 4.5v15l12.5-7.5L7 4.5Z",
    pausar: "M6.5 5h4v14h-4zM13.5 5h4v14h-4z",
    enviar: "M3 20.5 21.5 12 3 3.5V10l12 2-12 2v6.5Z",
    microfone:
        "M12 15a3.2 3.2 0 0 0 3.2-3.2V6a3.2 3.2 0 0 0-6.4 0v5.8A3.2 3.2 0 0 0 12 15Zm5.6-3.3a5.6 5.6 0 0 1-11.2 0H4.6a7.4 7.4 0 0 0 6.5 7.2V22h1.8v-3.1a7.4 7.4 0 0 0 6.5-7.2h-1.8Z",
};

export function Icone({ nome }) {
    const cheio = CHEIOS[nome];
    return (
        <svg
            className="icone"
            viewBox="0 0 24 24"
            aria-hidden="true"
            fill={cheio ? "currentColor" : "none"}
            stroke={cheio ? "none" : "currentColor"}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
        >
            <path d={cheio ?? LINHAS[nome]} />
        </svg>
    );
}

// Selo azul de conta verificada: oito gomos em volta de um miolo, com o ✓ no centro
export function Selo() {
    return (
        <svg className="selo" viewBox="0 0 24 24" role="img" aria-label="Conta verificada">
            <title>Conta verificada</title>
            <g fill="#1d8df0">
                <circle cx="12" cy="12" r="8" />
                {Array.from({ length: 8 }, (_, i) => {
                    const angulo = (i * Math.PI) / 4;
                    return (
                        <circle
                            key={i}
                            cx={12 + 7.2 * Math.cos(angulo)}
                            cy={12 + 7.2 * Math.sin(angulo)}
                            r="3.6"
                        />
                    );
                })}
            </g>
            <path
                d="m7.8 12.3 2.9 2.9 5.6-5.9"
                fill="none"
                stroke="#fff"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </svg>
    );
}
