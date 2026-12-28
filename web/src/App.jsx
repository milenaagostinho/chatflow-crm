import { Suspense, lazy } from "react";

// Cada tela carrega só o próprio código e estilo: o HeroUI do CRM não interfere no simulador
const Simulador = lazy(() => import("./pages/Simulador.jsx"));
const Crm = lazy(() => import("./pages/Crm.jsx"));

export default function App() {
    const caminho = window.location.pathname;

    if (caminho.startsWith("/simulador"))
        return (
            <Suspense>
                <Simulador />
            </Suspense>
        );
    if (caminho.startsWith("/crm"))
        return (
            <Suspense>
                <Crm />
            </Suspense>
        );

    return (
        <div className="inicio">
            <h1>ChatFlow CRM</h1>
            <p>Abra as duas telas lado a lado:</p>
            <a href="/simulador" target="_blank" rel="noreferrer">
                📱 ChatFlow
            </a>
            <a href="/crm" target="_blank" rel="noreferrer">
                💼 CRM
            </a>
        </div>
    );
}
