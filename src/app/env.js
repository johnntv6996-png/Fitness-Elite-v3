// app/env.js
// Определение окружения Dev/Prod в рантайме — без сборки и конфигов.
//
// Dev — это когда файлы отдаёт dev-server.py (localhost). Он отвечает
// на GET /__dev/ping, и это единственный надёжный признак Dev: имя хоста
// «localhost» может встретиться и у других серверов.
//
// В Dev: горячая подмена модулей (SSE от dev-server), подробные ошибки,
// dev-бейдж. В Prod: тихие логи, проверка обновлений при запуске.

export const ENV = {
  isDev: false,      // выставляется probeDev() до запуска приложения
  serverTime: null,   // время dev-сервера (для отладки рассинхрона)
  probedAt: null
};

/** Проверить, dev-сервер ли отдаёт файлы (вызывается один раз до main()). */
export async function probeDev() {
  if (location.protocol === 'file:' || location.protocol === 'content:') {
    // Открытие с диска / из файлового менеджера (локальная копия):
    // SW, hot-swap и /__dev/ping недоступны — это не Dev, просто
    // статическая копия без обновлений (её запускает boot-selector).
    return false;
  }
  try {
    const res = await fetch('/__dev/ping', { cache: 'no-store' });
    if (!res.ok) return false;
    const data = await res.json().catch(() => null);
    ENV.isDev = !!(data && data.ok && data.dev);
    ENV.serverTime = data?.time ?? null;
    ENV.probedAt = new Date().toISOString();
  } catch {
    ENV.isDev = false;
  }
  return ENV.isDev;
}
