import { io } from "socket.io-client";

export function conectarSocket() {
    return io({ transports: ["websocket"] });
}
