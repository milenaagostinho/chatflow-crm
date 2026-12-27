// Ícones em SVG, na cor do texto ao redor
const LINHAS = {
    emoji: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM8 14c1 1.7 2.3 2.500 4 2.500s3-.8 4-2.500M9 9.500v.01M15 9.500v.01",
    clipe: "m20 11-8.2 8.2a5 5 0 0 1-7-7l8.700-8.700a3.4 3.4 0 0 1 4.800 4.800l-8.700 8.700a1.7 1.7 0 0 1-2.4-2.4l7.800-7.900",
    camera: "M4 8h3.500L9 5.500h6L16.500 8H20a1 1 0 0 1 1 1v9.500a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1ZM12 16.500a3.3 3.3 0 1 0 0-6.600 3.3 3.3 0 0 0 0 6.600Z",
    relogio: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5.3l3 1.7",
    check: "m5 12.500 4.500 4.500L19 7",
    checks: "m1.500 12.500 4.500 4.500L15.500 7M11 16l1 1L21.500 7",
    mais: "M12 4.500v15M4.500 12h15",
    voltar: "M15 5l-7 7 7 7",
    fechar: "M6 6l12 12M18 6 6 18",
    lixeira: "M5 7h14M10 7V4.500h4V7M7 7l.8 12.500h8.4L17 7M10.2 10.500v5.500M13.800 10.500v5.500",
    foto: "M4 5h16v14H4zM4 16l4.500-4.500 4 4 2.500-2.500 5 5M15.500 9.500v.01",
    arquivo: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 15.500h6",
    baixar: "M12 4v11M7.500 11l4.500 4.500 4.500-4.500M5 20h14",
    lua: "M20 14.3A8.3 8.3 0 0 1 9.700 4a8.3 8.3 0 1 0 10.3 10.3Z",
    sol: "M12 16.2a4.2 4.2 0 1 0 0-8.4 4.2 4.2 0 0 0 0 8.4ZM12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.700l1.4-1.4M17.3 6.700l1.4-1.4",
    loja: "M4 9.5 5.5 4h13L20 9.5M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M5.5 12.5V20h13v-7.5M10 20v-4.5h4V20",
    alerta: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7.500v5.500M12 16.3v.01",
    conversas: "M4 5h16v11H9l-5 4V5Z",
    contatos: "M9 11.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7ZM2.500 19.500c.5-3.500 3-5.500 6.500-5.500s6 2 6.500 5.500M16 5a3.2 3.2 0 0 1 0 6.2M18 14.3c2 .7 3.2 2.500 3.500 5.2",
    funil: "M4 4h4v16H4zM10 4h4v11h-4zM16 4h4v7h-4z",
    tarefas: "M4 4h16v16H4zM8 12l3 3 5.500-6",
    painel: "M4 20V11M10 20V4M16 20v-7M21 20H3",
};
const CHEIOS = {
    tocar: "M7 4.500v15l12.500-7.500L7 4.500Z",
    pausar: "M6.500 5h4v14h-4zM13.500 5h4v14h-4z",
    enviar: "M3 20.500 21.500 12 3 3.500V10l12 2-12 2v6.500Z",
    microfone:
        "M12 15a3.2 3.2 0 0 0 3.2-3.2V6a3.2 3.2 0 0 0-6.4 0v5.800A3.2 3.2 0 0 0 12 15Zm5.600-3.3a5.600 5.600 0 0 1-11.2 0H4.600a7.4 7.4 0 0 0 6.500 7.2V22h1.800v-3.100a7.4 7.4 0 0 0 6.500-7.2h-1.800Z",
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
