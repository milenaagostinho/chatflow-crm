import Simulador from "./pages/simulador.jsx";

export default function App() {
    const caminho = window.location.pathname;

    if (caminho.startsWith("/simulador")) return <Simulador />;
    if (caminho.startsWith("/crm"))
        return <p className="inicio">A tela do CRM chega no Passo 9.</p>;

    return (
        <div className="inicio">
            <h1>ChatFlow CRM</h1>
            <p>Abra as duas telas lado a lado:</p>
            <a href="/simulador" target="_blank" rel="noreferrer">
                📱 Simulador de WhatsApp
            </a>
            <a href="/crm" target="_blank" rel="noreferrer">
                💼 CRM
            </a>
        </div>
    );
}
