import { Redis } from 'ioredis';

export function criarConexaoRedis() {
  return new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: null });
}

export function criarConexaoRedisApi() {
  return new Redis(process.env.REDIS_URL, { enableOfflineQueue: false });
}