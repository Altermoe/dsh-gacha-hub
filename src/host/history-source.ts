import { GachaError, linkLimit } from '../bridge.js'
import type { Game } from '../preferences.js'

type Market = 'cn' | 'global'

export interface HistoryAccess {
  game: Game
  market: Market
  authkey: string
  authkeyVersion: string
  signType: string
  lang: string
  region: string | null
}

const games = {
  genshin: {
    biz: 'hk4e',
    cn: 'https://public-operation-hk4e.mihoyo.com',
    global: 'https://public-operation-hk4e-sg.hoyoverse.com',
    apiPath: '/gacha_info/api/getGachaLog',
    historyPage: /^\/(?:hk4e|genshin|ys)\/event\/e20190909gacha(?:-v\d+)?\/index\.html$/,
  },
  'star-rail': {
    biz: 'hkrpg',
    cn: 'https://public-operation-hkrpg.mihoyo.com',
    global: 'https://public-operation-hkrpg-sg.hoyoverse.com',
    apiPath: '/common/hkrpg_gacha_record/api/getGachaLog',
    historyPage: /^\/hkrpg\/event\/e20211215gacha(?:-v\d+)?\/index\.html$/,
  },
} as const

const cnPages = ['https://webstatic.mihoyo.com', 'https://webstatic.miyoushe.com']
const globalPages = [
  'https://gs.hoyoverse.com',
  'https://webstatic-sea.hoyoverse.com',
  'https://webstatic-sea.mihoyo.com',
]

function linkMarket(game: Game, { origin, pathname }: URL): Market | undefined {
  const source = games[game]
  if (source.historyPage.test(pathname)) {
    if (cnPages.includes(origin)) return 'cn'
    if (globalPages.includes(origin)) return 'global'
  }
  if (game === 'genshin') {
    if (pathname !== source.apiPath && pathname !== `/event${source.apiPath}`) return
    if ([source.cn, 'https://hk4e-api.mihoyo.com'].includes(origin)) return 'cn'
    if ([source.global, 'https://hk4e-api-os.hoyoverse.com'].includes(origin)) return 'global'
  } else {
    if (!/^\/common\/(?:hkrpg_)?gacha_record\/api\/get(?:Ld)?GachaLog$/.test(pathname)) return
    if (
      [source.cn, 'https://api-takumi.mihoyo.com', 'https://hkrpg-api.mihoyo.com'].includes(origin)
    )
      return 'cn'
    if (
      [
        source.global,
        'https://api-os-takumi.mihoyo.com',
        'https://api-os-takumi.hoyoverse.com',
        'https://hkrpg-api-os.hoyoverse.com',
      ].includes(origin)
    )
      return 'global'
  }
}

export function readHistoryLink(game: Game, link: string): HistoryAccess {
  const url = link.length <= linkLimit ? URL.parse(link.trim()) : null
  if (!url || url.username || url.password) throw new GachaError('invalid-link')
  const market = linkMarket(game, url)
  if (!market) {
    const otherGame = game === 'genshin' ? 'star-rail' : 'genshin'
    throw new GachaError(linkMarket(otherGame, url) ? 'wrong-game' : 'invalid-link')
  }

  const params = url.searchParams
  const biz = params.get('game_biz')
  if (biz && biz !== `${games[game].biz}_${market}`) throw new GachaError('wrong-game')
  const app = params.get('auth_appid')
  const authkey = params.get('authkey')?.replaceAll(' ', '+')
  const authkeyVersion = params.get('authkey_ver') ?? '1'
  const signType = params.get('sign_type') ?? '2'
  const lang = params.get('lang') ?? 'zh-cn'
  const region = params.get('region') || null
  if (
    params.getAll('authkey').length !== 1 ||
    !authkey ||
    !/^[a-z0-9+/=_%.~-]+$/i.test(authkey) ||
    (app !== null && app !== 'webview_gacha') ||
    !/^\d{1,3}$/.test(authkeyVersion) ||
    !/^\d{1,3}$/.test(signType) ||
    !/^[a-z]{2}(?:-[a-z]{2})?$/i.test(lang) ||
    (region !== null && !/^[a-z0-9_]{1,32}$/.test(region))
  )
    throw new GachaError('invalid-link')

  return { game, market, authkey, authkeyVersion, signType, lang: lang.toLowerCase(), region }
}

export function historyUrl(
  access: HistoryAccess,
  pool: string,
  endId: string,
  page: number,
): string {
  const source = games[access.game]
  const collaboration = access.game === 'star-rail' && (pool === '21' || pool === '22')
  const path = collaboration
    ? source.apiPath.replace('getGachaLog', 'getLdGachaLog')
    : source.apiPath
  const params = new URLSearchParams({
    auth_appid: 'webview_gacha',
    authkey: access.authkey,
    authkey_ver: access.authkeyVersion,
    sign_type: access.signType,
    game_biz: `${source.biz}_${access.market}`,
    lang: access.lang,
    gacha_type: pool,
    size: '20',
    end_id: endId,
    page: String(page),
  })
  if (access.region) params.set('region', access.region)
  return `${source[access.market]}${path}?${params}`
}
