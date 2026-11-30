// core/update-checker.js
// Проверка обновлений приложения с GitHub с обходом CORS.
//
// Контекст: приложение может запускаться из file:// (Acode->Run на телефоне,
// открытие HTML из файлового менеджера) или с любого HTTP-хоста. В обоих случаях
// браузер блокирует кросс-доменные запросы, если сервер не отдаёт
// Access-Control-Allow-Origin. К счастью, api.github.com и raw.githubusercontent.com
// оба отдают `Access-Control-Allow-Origin: *` — значит обычный fetch() работает
// из любого источника, включая file://.
//
// Главный подводный камень, который ломал предыдущую реализацию: `mode: 'no-cors'`
// в fetch() «успешно» выполняет запрос, но СКРЫВАЕТ ответ (response.type === 'opaque',
// читать тело нельзя). Поэтому проверка релизов всегда падала в заглушку. Здесь
// no-cors не используется — мы читаем ответ напрямую.
//
// Поддерживаемые форматы URL репозитория (поле ввода в дев-панели):
//   1. https://github.com/user/repo
//   2. https://github.com/user/repo.git
//   3. https://github.com/user/repo/branches/main
//   4. https://raw.githubusercontent.com/user/repo/main/version.json  (прямой)
//   5. user/repo  (короткий формат)
//
// Стратегия проверки:
//   Шаг 1. Если URL ведёт на version.json (raw) — тянем и сравниваем с текущей версией.
//   Шаг 2. Иначе строим URL вида raw.githubusercontent.com/user/repo/<branch>/version.json
//          и пробуем (branch = 'main', затем 'master').
//   Шаг 3. Fallback — api.github.com/repos/user/repo/releases/latest (даёт tag_name
//          последнего релиза, требует только CORS, без токена; лимит 60 запросов/час
//          на IP — для ручной проверки из дев-панели более чем достаточно).
//
// Версия приложения берётся из environment.appVersion (если есть) либо из поля в
// localStorage 'fe_app_version' — это позволяет сравнивать семантические версии.

const TIMEOUT_MS = 12000;

// Публичные CORS-прокси на случай, если GitHub API упрётся в rate-limit или
// raw временно не отдаёт CORS. Используются ТОЛЬКО как последний fallback.
// Каждый оборачивает ответ в plain text, читаемый через fetch.
const CORS_PROXIES = [
  (url) => `https://corsproxy.io/?url=${encodeURIComponent(url)}`,
  (url) => `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`
];

const SEMVER_RE = /^v?(\d+)\.(\d+)\.(\d+)(?:-([\w.-]+))?(?:\+([\w.-]+))?$/i;

/** Сравнить две семантические версии. Возвращает: -1 (a<b), 0 (равны), 1 (a>b). */
export function compareVersions(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) {
    // fallback на лексическое сравнение строк
    return String(a) === String(b) ? 0 : (String(a) < String(b) ? -1 : 1);
  }
  if (pa.major !== pb.major) return pa.major < pb.major ? -1 : 1;
  if (pa.minor !== pb.minor) return pa.minor < pb.minor ? -1 : 1;
  if (pa.patch !== pb.patch) return pa.patch < pb.patch ? -1 : 1;
  // pre-release (1.0.0-beta < 1.0.0)
  if (pa.pre && !pb.pre) return -1;
  if (!pa.pre && pb.pre) return 1;
  if (pa.pre && pb.pre) return pa.pre < pb.pre ? -1 : (pa.pre > pb.pre ? 1 : 0);
  return 0;
}

function parseSemver(v) {
  const m = SEMVER_RE.exec(String(v ?? '').trim());
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    pre: m[4] || null
  };
}

/**
 * Разобрать пользовательский URL репозитория в структуру.
 * @returns {{owner:string, repo:string, rawVersionUrl:string|null, branch:string|null}|null}
 */
export function parseRepoUrl(input) {
  if (!input || typeof input !== 'string') return null;
  const url = input.trim();

  // Прямой raw URL на version.json (поддерживаем произвольный путь: .../main/version.json,
  // .../main/foo/version.json и т.п.).
  const rawMatch = url.match(/raw\.githubusercontent\.com\/([\w.-]+)\/([\w.-]+)\/([\w.-]+)\/(.+\/)?version\.json$/i);
  if (rawMatch) {
    return {
      owner: rawMatch[1],
      repo: rawMatch[2],
      branch: rawMatch[3],
      rawVersionUrl: url
    };
  }

  // Обычный github.com/user/repo[.git][/...]
  const ghMatch = url.match(/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#]|$)/i);
  if (ghMatch) {
    return { owner: ghMatch[1], repo: ghMatch[2], branch: null, rawVersionUrl: null };
  }

  // Короткий формат user/repo
  const shortMatch = url.match(/^([\w.-]+)\/([\w.-]+)$/);
  if (shortMatch) {
    return { owner: shortMatch[1], repo: shortMatch[2], branch: null, rawVersionUrl: null };
  }

  return null;
}

async function fetchWithTimeout(url, opts = {}, timeout = TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    return await fetch(url, { ...opts, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJson(url, opts = {}) {
  const res = await fetchWithTimeout(url, opts);
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
  return res.json();
}

async function fetchText(url, opts = {}) {
  const res = await fetchWithTimeout(url, opts);
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
  return res.text();
}

/** Попробовать fetch через CORS-прокси, если прямой запрос упал. */
async function fetchJsonResilient(url, opts = {}) {
  try {
    return await fetchJson(url, opts);
  } catch (directErr) {
    // Прямой не прошёл — пробуем прокси
    for (const proxy of CORS_PROXIES) {
      try {
        return await fetchJson(proxy(url), opts);
      } catch {
        // следующий прокси
      }
    }
    throw directErr;
  }
}

/**
 * Получить информацию о последнем релизе через GitHub Releases API.
 * @param {{owner:string, repo:string}} repo
 * @returns {Promise<{tag:string, name:string, url:string, publishedAt:string}|null>}
 */
async function getLatestRelease({ owner, repo }) {
  const apiUrl = `https://api.github.com/repos/${owner}/${repo}/releases/latest`;
  try {
    const data = await fetchJsonResilient(apiUrl, {
      headers: { 'Accept': 'application/vnd.github+json' }
    });
    return {
      tag: data.tag_name || '',
      name: data.name || data.tag_name || '',
      url: data.html_url || `https://github.com/${owner}/${repo}/releases`,
      publishedAt: data.published_at || ''
    };
  } catch {
    return null;
  }
}

/**
 * Прочитать версию из репозитория. Пробуем по очереди:
 *   1. version.json (поля: version | appVersion | tag)
 *   2. package.json (поле version — стандарт npm)
 * в ветках main / master (или явно указанной).
 *
 * @param {{owner:string, repo:string, branch:string|null}} repo
 * @returns {Promise<{version:string, url:string, source:'version.json'|'package.json'}|null>}
 */
async function getVersionJson(repo) {
  const branches = repo.branch ? [repo.branch] : ['main', 'master'];
  // Файлы-кандидаты и функция извлечения версии из тела.
  const candidates = [
    { file: 'version.json', pick: (d) => d.version || d.appVersion || d.tag || '' },
    { file: 'package.json', pick: (d) => d.version || '' }
  ];

  for (const br of branches) {
    for (const c of candidates) {
      const rawUrl = `https://raw.githubusercontent.com/${repo.owner}/${repo.repo}/${br}/${c.file}`;
      try {
        const text = await fetchText(rawUrl);
        const data = JSON.parse(text);
        const version = String(c.pick(data) || '').trim();
        if (version) {
          return { version, url: rawUrl, source: c.file };
        }
      } catch {
        // файла нет или ветка не существует — пробуем следующий
      }
    }
  }
  return null;
}

/**
 * Главная точка: проверить обновления.
 *
 * @param {string} repoUrl — URL репозитория из поля ввода
 * @param {string} currentVersion — текущая версия приложения (например '5.0.0')
 * @returns {Promise<{
 *   hasUpdate: boolean,
 *   currentVersion: string,
 *   latestVersion: string|null,
 *   release: {tag,name,url,publishedAt}|null,
 *   source: 'version.json'|'releases-api'|'none',
 *   repo: {owner,repo,branch}|null,
 *   error: string|null
 * }>}
 */
export async function checkForUpdates(repoUrl, currentVersion = '') {
  const cur = String(currentVersion || '').trim();

  const parsed = parseRepoUrl(repoUrl);
  if (!parsed) {
    return {
      hasUpdate: false,
      currentVersion: cur,
      latestVersion: null,
      release: null,
      source: 'none',
      repo: null,
      error: 'Неверный формат ссылки GitHub. Ожидается https://github.com/user/repo'
    };
  }

  // 1. version.json / package.json (raw) — приоритет, т.к. даёт точное сравнение версий.
  // Запрос выполняем всегда (даже если текущая версия неизвестна) — иначе в браузере
  // при пустом 'fe_app_version' проверка вообще не шла бы дальше фолбэка на API.
  {
    const vj = await getVersionJson(parsed);
    if (vj) {
      const hasUpdate = cur ? compareVersions(vj.version, cur) > 0 : false;
      // Дополнительно подтянем инфо о релизе (не критично).
      const release = await getLatestRelease(parsed);
      return {
        hasUpdate,
        currentVersion: cur,
        latestVersion: vj.version,
        release,
        source: vj.source === 'package.json' ? 'package.json (raw)' : 'version.json (raw)',
        repo: parsed,
        error: null
      };
    }
  }

  // 2. Fallback — GitHub Releases API.
  const release = await getLatestRelease(parsed);
  if (release && release.tag) {
    const latest = release.tag.replace(/^v/, '');
    const hasUpdate = cur ? compareVersions(latest, cur) > 0 : false;
    return {
      hasUpdate,
      currentVersion: cur,
      latestVersion: latest,
      release,
      source: 'GitHub Releases API',
      repo: parsed,
      error: null
    };
  }

  return {
    hasUpdate: false,
    currentVersion: cur,
    latestVersion: null,
    release: null,
    source: 'none',
    repo: parsed,
    error: 'Не удалось получить информацию о версии. Проверьте, что репозиторий публичный и содержит version.json или релизы.'
  };
}

/**
 * Очистить кэш обновлений (если он будет добавлен). Пока no-op, оставлено для
 * единообразия API — дев-панель вызывает всегда.
 */
export function clearUpdateCache() {
  try {
    localStorage.removeItem('fe_dev_update_cache');
  } catch {
    // приватный режим
  }
}
