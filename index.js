// @ts-check
/**
 * Cloudflare Worker - GitHub Proxy (ES Modules 版本)
 *
 * 部署方式：
 * 1. 在 wrangler.toml 設定 main = "index.js"、compatibility_date 不要過舊
 * 2. 或直接在 Cloudflare Dashboard 的 Worker 編輯器中貼上本檔案內容
 */

/** 靜態資源來源 */
const ASSET_URL = 'https://raw.githubusercontent.com/'
/** 路徑前綴。若自訂路由為 example.com/gh/*，請改為 '/gh/'，注意：少一個斜線都會錯！ */
const DEFAULT_PREFIX = '/'
/** 分支文件是否使用 jsDelivr CDN，0 為關閉 */
const DEFAULT_JSDELIVR = 0
/** 白名單，路徑包含其中字串才會放行，例如 ['/username/']；空陣列表示全部放行 */
const DEFAULT_WHITE_LIST = ['/poychang/']

/** @type {ResponseInit} */
const PREFLIGHT_INIT = {
  status: 204,
  headers: {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,PUT,PATCH,TRACE,DELETE,HEAD,OPTIONS',
    'access-control-max-age': '1728000',
  },
}

// GitHub 各種 URL 樣式
const RE_RELEASES_ARCHIVE = /^(?:https?:\/\/)?github\.com\/.+?\/.+?\/(?:releases|archive)\/.*$/i
const RE_BLOB_RAW         = /^(?:https?:\/\/)?github\.com\/.+?\/.+?\/(?:blob|raw)\/.*$/i
const RE_INFO_GIT         = /^(?:https?:\/\/)?github\.com\/.+?\/.+?\/(?:info|git-).*$/i
const RE_RAW_HOST         = /^(?:https?:\/\/)?raw\.(?:githubusercontent|github)\.com\/.+?\/.+?\/.+?\/.+$/i
const RE_GIST             = /^(?:https?:\/\/)?gist\.(?:githubusercontent|github)\.com\/.+?\/.+?\/.+$/i
const RE_TAGS             = /^(?:https?:\/\/)?github\.com\/.+?\/.+?\/tags.*$/i

const ALL_PATTERNS = [
  RE_RELEASES_ARCHIVE,
  RE_BLOB_RAW,
  RE_INFO_GIT,
  RE_RAW_HOST,
  RE_GIST,
  RE_TAGS,
]

/**
 * 建立統一格式的 Response（不會 mutate 傳入的 headers 物件）
 * @param {BodyInit | null} body
 * @param {number} status
 * @param {Record<string, string>} headers
 */
function makeRes(body, status = 200, headers = {}) {
  return new Response(body, {
    status,
    headers: { ...headers, 'access-control-allow-origin': '*' },
  })
}

/**
 * 安全地建立 URL 物件，失敗時回傳 null
 * @param {string} urlStr
 * @returns {URL | null}
 */
function safeNewUrl(urlStr) {
  try {
    return new URL(urlStr)
  } catch {
    return null
  }
}

/**
 * 判斷字串是否符合任一 GitHub 樣式
 * @param {string} u
 */
function checkUrl(u) {
  return ALL_PATTERNS.some((re) => re.test(u))
}

/**
 * 主要請求處理
 * @param {Request} req
 */
async function fetchHandler(req) {
  const urlObj = new URL(req.url)

  // 支援 ?q= 形式的轉址
  const q = urlObj.searchParams.get('q')
  if (q) {
    return Response.redirect('https://' + urlObj.host + DEFAULT_PREFIX + q, 301)
  }

  // cloudflare worker 會把路徑中的 `//` 合併成 `/`
  const path = urlObj.href
    .slice(urlObj.origin.length + DEFAULT_PREFIX.length)
    .replace(/^https?:\/+/, 'https://')

  if (
    RE_RELEASES_ARCHIVE.test(path) ||
    RE_INFO_GIT.test(path) ||
    RE_GIST.test(path) ||
    RE_TAGS.test(path)
  ) {
    return httpHandler(req, path)
  }

  if (RE_BLOB_RAW.test(path)) {
    if (DEFAULT_JSDELIVR) {
      const redirectUrl = path
        .replace('/blob/', '@')
        .replace(/^(?:https?:\/\/)?github\.com/, 'https://cdn.jsdelivr.net/gh')
      return Response.redirect(redirectUrl, 302)
    }
    return httpHandler(req, path.replace('/blob/', '/raw/'))
  }

  if (RE_RAW_HOST.test(path)) {
    if (DEFAULT_JSDELIVR) {
      const redirectUrl = path
        .replace(/(?<=com\/.+?\/.+?)\/(.+?\/)/, '@$1')
        .replace(
          /^(?:https?:\/\/)?raw\.(?:githubusercontent|github)\.com/,
          'https://cdn.jsdelivr.net/gh'
        )
      return Response.redirect(redirectUrl, 302)
    }
    return httpHandler(req, path)
  }

  // Fallback：回傳靜態資源。為防 SSRF，若 path 仍含絕對 URL，直接 404
  if (/^https?:\/\//i.test(path)) {
    return makeRes('not found', 404)
  }
  return fetch(ASSET_URL + path)
}

/**
 * 處理代理請求（含白名單檢查、CORS preflight）
 * @param {Request} req
 * @param {string} pathname
 */
function httpHandler(req, pathname) {
  const reqHdrRaw = req.headers

  // CORS preflight
  if (
    req.method === 'OPTIONS' &&
    reqHdrRaw.has('access-control-request-headers')
  ) {
    return new Response(null, PREFLIGHT_INIT)
  }

  // 白名單檢查
  if (DEFAULT_WHITE_LIST.length > 0 && !DEFAULT_WHITE_LIST.some((w) => pathname.includes(w))) {
    return new Response('blocked', { status: 403 })
  }

  const urlStr = /^https?:\/\//i.test(pathname) ? pathname : 'https://' + pathname
  const urlObj = safeNewUrl(urlStr)
  if (!urlObj) {
    return makeRes('invalid url: ' + urlStr, 400)
  }

  /** @type {RequestInit & { duplex?: 'half' }} */
  const reqInit = {
    method: req.method,
    headers: new Headers(reqHdrRaw),
    redirect: 'manual',
    body: req.body,
  }
  // 帶 body 的請求（POST/PUT/PATCH）在新版 fetch API 必須宣告 duplex
  if (req.body) {
    reqInit.duplex = 'half'
  }

  return proxy(urlObj, reqInit)
}

/**
 * 實際發出代理請求並處理回應 header
 * @param {URL} urlObj
 * @param {RequestInit & { duplex?: 'half' }} reqInit
 * @returns {Promise<Response>}
 */
async function proxy(urlObj, reqInit) {
  const res = await fetch(urlObj.href, reqInit)
  const resHdrNew = new Headers(res.headers)

  const location = resHdrNew.get('location')
  if (location) {
    if (checkUrl(location)) {
      // 仍是 GitHub 系列 URL，改寫成走 proxy
      resHdrNew.set('location', DEFAULT_PREFIX + location)
    } else {
      // 非 GitHub URL，直接讓 fetch 自動跟隨
      return fetch(location, { ...reqInit, redirect: 'follow' })
    }
  }

  resHdrNew.set('access-control-expose-headers', '*')
  resHdrNew.set('access-control-allow-origin', '*')
  resHdrNew.delete('content-security-policy')
  resHdrNew.delete('content-security-policy-report-only')
  resHdrNew.delete('clear-site-data')

  return new Response(res.body, {
    status: res.status,
    headers: resHdrNew,
  })
}

/**
 * ES Modules entry point for Cloudflare Workers
 * @see https://developers.cloudflare.com/workers/runtime-apis/handlers/fetch/
 */
export default {
  /**
   * @param {Request} request
   */
  async fetch(request) {
    try {
      return await fetchHandler(request)
    } catch (err) {
      const stack = err instanceof Error ? err.stack : String(err)
      return makeRes('cfworker error:\n' + stack, 502)
    }
  },
}
