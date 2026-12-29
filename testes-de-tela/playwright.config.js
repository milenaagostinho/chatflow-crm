import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
    testDir: ".",
    workers: 1, // todos usam o mesmo CRM
    retries: process.env.CI ? 1 : 0,
    timeout: 30_000,
    expect: { timeout: 10_000 },
    forbidOnly: Boolean(process.env.CI),
    reporter: "list",
    outputDir: "resultado", // foto e gravação de cada teste que falhar
    use: {
        baseURL: process.env.ENDERECO ?? "http://localhost:8080",
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 860 },
        locale: "pt-BR",
        timezoneId: "America/Sao_Paulo",
        colorScheme: "light",
        screenshot: "only-on-failure",
        trace: "retain-on-failure",
        permissions: ["microphone"],
        launchOptions: {
            // Um microfone de mentira, para gravar áudio sem aparelho
            args: [
                "--use-fake-device-for-media-stream",
                "--use-fake-ui-for-media-stream",
            ],
        },
    },
    projects: [
        { name: "preparar", testMatch: "primeiro-acesso.spec.js" },
        {
            name: "telas",
            testIgnore: "primeiro-acesso.spec.js",
            dependencies: ["preparar"],
        },
    ],
});
