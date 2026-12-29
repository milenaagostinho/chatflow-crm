// Teste de carga (k6): muitos clientes escrevem ao mesmo tempo, com um pico no meio.
// Responde a duas perguntas: o webhook continua rápido? Alguma mensagem se perde ou duplica?
import http from "k6/http";
import { check, fail, sleep } from "k6";
import exec from "k6/execution";
import { Counter, Trend } from "k6/metrics";

const ENDERECO = __ENV.ENDERECO || "http://localhost:8080";
const PICO = Number(__ENV.PICO) || 300; // mensagens por segundo
const NORMAL = Math.ceil(PICO / 6);
const POR_CLIENTE = 20; // mensagens de cada cliente

const tempoDaFila = new Trend("tempo_para_esvaziar_a_fila", true);
const clientesCertos = new Counter("clientes_certos"); // tudo gravado, uma vez só
const clientesErrados = new Counter("clientes_errados"); // faltou ou repetiu

export const options = {
    scenarios: {
        // Ritmo fixo: se o sistema ficar lento, as mensagens continuam chegando, como na vida real
        clientes: {
            executor: "ramping-arrival-rate",
            startRate: NORMAL,
            timeUnit: "1s",
            preAllocatedVUs: Math.max(50, Math.ceil(PICO / 3)),
            maxVUs: Math.max(500, PICO),
            stages: [
                { target: NORMAL, duration: "20s" }, // movimento normal
                { target: PICO, duration: "10s" }, // sobe
                { target: PICO, duration: "20s" }, // pico
                { target: NORMAL, duration: "10s" }, // desce
            ],
        },
        // Depois da carga: confere no banco, cliente por cliente
        conferencia: {
            executor: "per-vu-iterations",
            exec: "conferir",
            startTime: "61s",
            maxDuration: "4m",
        },
    },
    // Se algum limite for passado, o teste falha
    thresholds: {
        "http_req_failed{scenario:clientes}": ["rate<0.01"],
        "http_req_duration{scenario:clientes}": ["p(95)<500"],
        clientes_errados: ["count==0"], // aqui não há tolerância
        clientes_certos: ["count>0"], // e a conferência precisa ter rodado
        dropped_iterations: ["count<100"], // o computador conseguiu gerar o ritmo pedido
    },
};

const telefoneDe = (inicio, cliente) => `55119${inicio + cliente}`;

function fila() {
    const resposta = http.get(`${ENDERECO}/health`);
    return resposta.status === 200 ? resposta.json("fila") : null;
}

export function setup() {
    if (!fila()) fail(`O sistema não respondeu em ${ENDERECO}`);
    // Telefones novos a cada vez, para uma execução não se misturar com outra
    return { inicio: 10_000_000 + Math.floor(Math.random() * 80_000_000) };
}

export default function ({ inicio }) {
    const numero = exec.scenario.iterationInTest;
    const cliente = Math.floor(numero / POR_CLIENTE);
    const enviar = () =>
        http.post(
            `${ENDERECO}/webhooks/whatsapp`,
            JSON.stringify({
                externalId: `carga-${inicio}-${numero}`,
                phone: telefoneDe(inicio, cliente),
                name: `Cliente ${cliente}`,
                text: `Mensagem ${numero % POR_CLIENTE}`,
            }),
            { headers: { "Content-Type": "application/json" } },
        );

    check(enviar(), { "webhook aceitou": (r) => r.status === 202 });
    // Uma em cada 20 chega repetida, como fazem as integrações quando ficam em dúvida
    if (numero % POR_CLIENTE === 0)
        check(enviar(), { "webhook aceitou a repetida": (r) => r.status === 202 });
}

export function conferir({ inicio }) {
    // Espera as últimas mensagens saírem e o worker gravar tudo
    while (exec.instance.vusActive > 1) sleep(0.2);
    const comeco = Date.now();
    for (;;) {
        const atual = fila();
        if (atual && atual.wait + atual.active + atual.delayed === 0) break;
        if (Date.now() - comeco > 180_000) {
            console.error("A fila não esvaziou em 3 minutos");
            break;
        }
        sleep(0.5);
    }
    tempoDaFila.add(Date.now() - comeco);

    // As mensagens são numeradas em ordem, então dá para saber quantas cada cliente mandou
    const enviadas = exec.instance.iterationsCompleted;
    let gravadas = 0;
    for (let cliente = 0; cliente * POR_CLIENTE < enviadas; cliente++) {
        const telefone = telefoneDe(inicio, cliente);
        const resposta = http.get(`${ENDERECO}/api/simulator/messages?phone=${telefone}`);
        const textos = resposta.json("mensagens").map((m) => m.body);
        const esperadas = Math.min(POR_CLIENTE, enviadas - cliente * POR_CLIENTE);
        const certo = textos.length === esperadas && new Set(textos).size === esperadas;
        (certo ? clientesCertos : clientesErrados).add(1);
        gravadas += textos.length;
    }
    console.log(`${enviadas} mensagens enviadas, ${gravadas} gravadas no banco`);
}
