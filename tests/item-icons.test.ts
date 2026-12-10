import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import iconMap from '../assets/draw-items/genshin/item-icon-map.json' with { type: 'json' }
import starRailIconMap from '../assets/draw-items/star-rail/item-icon-map.json' with { type: 'json' }
import drawItemNames from '../src/client/draw-item-names.json' with { type: 'json' }
import drawItemWeaponTypes from '../src/client/draw-item-weapon-types.json' with { type: 'json' }
import starRailItemNames from '../src/client/star-rail-item-names.json' with { type: 'json' }
import {
  drawItemIcons,
  drawItemTypeIcons,
  drawItemWeaponType,
  findDrawItemIcon,
  resolveDrawItemIcon,
} from '../src/client/item-icons.js'

const iconDirectory = fileURLToPath(new URL('../assets/draw-items/genshin/', import.meta.url))
const typeIconDirectory = fileURLToPath(
  new URL('../assets/draw-items/genshin/types/', import.meta.url),
)
const starRailIconDirectory = fileURLToPath(
  new URL('../assets/draw-items/star-rail/', import.meta.url),
)
// Icons for the Traveler and trial mannequins are not part of the UIGF item dictionary.
const iconsWithoutNames = new Set(['10000005', '10000007', '10000117', '10000118'])

async function listIcons() {
  const files = (await readdir(iconDirectory)).filter((file) => file.endsWith('.webp'))
  return new Map(
    await Promise.all(
      files.map(
        async (file) =>
          [file.slice(0, -'.webp'.length), await readFile(join(iconDirectory, file))] as const,
      ),
    ),
  )
}

async function listTypeIcons() {
  const files = (await readdir(typeIconDirectory)).filter((file) => file.endsWith('.webp'))
  return new Map(
    await Promise.all(
      files.map(
        async (file) =>
          [file.slice(0, -'.webp'.length), await readFile(join(typeIconDirectory, file))] as const,
      ),
    ),
  )
}

async function listStarRailIcons() {
  const files = (await readdir(starRailIconDirectory)).filter((file) => file.endsWith('.webp'))
  return new Map(
    await Promise.all(
      files.map(
        async (file) =>
          [
            file.slice(0, -'.webp'.length),
            await readFile(join(starRailIconDirectory, file)),
          ] as const,
      ),
    ),
  )
}

test('every bundled Genshin icon is a WebP file and has a name mapping', async () => {
  const icons = await listIcons()
  assert.ok(icons.size >= 378)
  const namedIds = new Set(Object.values(drawItemNames))
  for (const [itemId, bytes] of icons) {
    assert.equal(bytes.subarray(0, 4).toString('ascii'), 'RIFF', itemId)
    assert.equal(bytes.subarray(8, 12).toString('ascii'), 'WEBP', itemId)
    if (!iconsWithoutNames.has(itemId)) {
      assert.ok(namedIds.has(itemId), `Missing UIGF name for icon ${itemId}`)
    }
  }
  for (const [name, itemId] of Object.entries(drawItemNames)) {
    assert.ok(name.trim(), 'UIGF name must not be empty')
    assert.ok(icons.has(itemId), `Name ${JSON.stringify(name)} points at missing icon ${itemId}`)
  }
})

test('the icon map lists every bundled icon by item ID', async () => {
  const icons = await listIcons()
  assert.deepEqual(Object.keys(iconMap).sort(), [...icons.keys()].sort())
  for (const [itemId, file] of Object.entries(iconMap)) {
    assert.equal(file, `${itemId}.webp`)
  }
})

test('the icon set covers the newer 4/5 star characters and non-gacha avatars', async () => {
  const icons = await listIcons()
  for (const itemId of ['10000062', '10000005', '10000007', '10000117', '10000118']) {
    assert.ok(icons.has(itemId), `Missing icon ${itemId}`)
  }
  for (const [name, itemId] of [
    ['埃洛伊', '10000062'],
    ['七七', '10000035'],
    ['沃雅妮莎', '10000140'],
    ['薇斯纳', '10000143'],
    ['奥黛塔', '10000150'],
  ] as const) {
    assert.equal(drawItemNames[name], itemId)
  }
})

test('the icon set covers weapons across all rarities', async () => {
  const icons = await listIcons()
  for (const itemId of ['11101', '11304', '11401', '11501', '13501', '14511']) {
    assert.ok(icons.has(itemId), `Missing weapon icon ${itemId}`)
  }
  for (const [name, itemId] of [
    ['暗铁剑', '11304'],
    ['西风剑', '11401'],
    ['风鹰剑', '11501'],
    ['护摩之杖', '13501'],
    ['Favonius Sword', '11401'],
  ] as const) {
    assert.equal(drawItemNames[name], itemId)
  }
})

test('weapon type fallback icons are complete and valid WebP files', async () => {
  const icons = await listTypeIcons()
  assert.deepEqual([...icons.keys()].sort(), ['bow', 'catalyst', 'claymore', 'polearm', 'sword'])
  for (const [weaponType, bytes] of icons) {
    assert.equal(bytes.subarray(0, 4).toString('ascii'), 'RIFF', weaponType)
    assert.equal(bytes.subarray(8, 12).toString('ascii'), 'WEBP', weaponType)
  }
  for (const weaponType of Object.values(drawItemWeaponTypes)) {
    assert.ok(icons.has(weaponType), `Missing fallback icon for ${weaponType}`)
  }
})

test('weapon names and item ID prefixes resolve to a weapon type', () => {
  assert.deepEqual(
    new Set(Object.values(drawItemWeaponTypes)),
    new Set(['bow', 'catalyst', 'claymore', 'polearm', 'sword']),
  )
  for (const [name, weaponType] of [
    ['冷刃', 'sword'],
    ['天空之傲', 'claymore'],
    ['和璞鸢', 'polearm'],
    ['阿莫斯之弓', 'bow'],
    ['祭礼残章', 'catalyst'],
    ['Favonius Sword', 'sword'],
  ] as const) {
    assert.equal(drawItemWeaponTypes[name], weaponType)
  }
  assert.equal(drawItemWeaponType('11501'), 'sword')
  assert.equal(drawItemWeaponType('12501'), 'claymore')
  assert.equal(drawItemWeaponType('13501'), 'polearm')
  assert.equal(drawItemWeaponType('14511'), 'catalyst')
  assert.equal(drawItemWeaponType('15501'), 'bow')
  assert.equal(drawItemWeaponType('', '冷刃'), 'sword')
  assert.equal(drawItemWeaponType('', 'unknown weapon'), undefined)
})

test('every bundled Star Rail icon is a valid WebP file', async () => {
  const icons = await listStarRailIcons()
  assert.ok(icons.size >= 271)
  for (const [itemId, bytes] of icons) {
    assert.equal(bytes.subarray(0, 4).toString('ascii'), 'RIFF', itemId)
    assert.equal(bytes.subarray(8, 12).toString('ascii'), 'WEBP', itemId)
  }
  assert.deepEqual(Object.keys(starRailIconMap).sort(), [...icons.keys()].sort())
  for (const [itemId, file] of Object.entries(starRailIconMap)) {
    assert.equal(file, `${itemId}.webp`)
  }
})

test('Star Rail character and light cone names map to bundled icons', async () => {
  const icons = await listStarRailIcons()
  assert.equal(new Set(Object.values(starRailItemNames)).size, 183)
  for (const [name, itemId] of Object.entries(starRailItemNames)) {
    assert.ok(name.trim(), 'UIGF Star Rail name must not be empty')
    assert.ok(icons.has(itemId), `Name ${JSON.stringify(name)} points at missing icon ${itemId}`)
  }
  for (const [name, itemId] of [
    ['三月七', '1224'],
    ['丹恒', '1002'],
    ['姬子', '1003'],
    ['银河铁道之夜', '23000'],
    ['「我」的诞生', '21006'],
    ['March 7th', '1224'],
  ] as const) {
    assert.equal(starRailItemNames[name], itemId)
  }
})

test('draw icons resolve by item ID first and then by localized item name', (context) => {
  context.mock.method(drawItemIcons.genshin, 'get', (itemId: string) =>
    ['10000021', '11401', '11501', '9001'].includes(itemId)
      ? `data:image/webp;base64,${itemId}`
      : undefined,
  )

  assert.equal(findDrawItemIcon('genshin', '9001'), 'data:image/webp;base64,9001')
  assert.equal(findDrawItemIcon('genshin', '9001', '安柏'), 'data:image/webp;base64,9001')
  assert.equal(findDrawItemIcon('genshin', '11401'), 'data:image/webp;base64,11401')
  assert.equal(findDrawItemIcon('genshin', '', '安柏'), 'data:image/webp;base64,10000021')
  assert.equal(findDrawItemIcon('genshin', '', ' amber '), 'data:image/webp;base64,10000021')
  assert.equal(findDrawItemIcon('genshin', '', '风鹰剑'), 'data:image/webp;base64,11501')
  assert.equal(findDrawItemIcon('genshin', '', 'Favonius Sword'), 'data:image/webp;base64,11401')
  assert.equal(findDrawItemIcon('genshin', '', 'Unknown item'), undefined)
  assert.equal(findDrawItemIcon('genshin', '', undefined), undefined)
  assert.equal(findDrawItemIcon('star-rail', '', '安柏'), undefined)
})

test('Star Rail draw icons resolve by item ID and localized name', (context) => {
  context.mock.method(drawItemIcons['star-rail'], 'get', (itemId: string) =>
    ['1224', '23000'].includes(itemId) ? `data:image/webp;base64,${itemId}` : undefined,
  )

  assert.equal(findDrawItemIcon('star-rail', '1224'), 'data:image/webp;base64,1224')
  assert.equal(findDrawItemIcon('star-rail', '', '三月七'), 'data:image/webp;base64,1224')
  assert.equal(findDrawItemIcon('star-rail', '', 'March 7th'), 'data:image/webp;base64,1224')
  assert.equal(findDrawItemIcon('star-rail', '', '银河铁道之夜'), 'data:image/webp;base64,23000')
  assert.equal(findDrawItemIcon('star-rail', '', '安柏'), undefined)
  assert.equal(findDrawItemIcon('genshin', '', '三月七'), undefined)
})

test('draw icons prefer item-specific icons and then fall back to the weapon type', (context) => {
  context.mock.method(drawItemIcons.genshin, 'get', (itemId: string) =>
    itemId === '10000021' ? 'data:image/webp;base64,amber' : undefined,
  )
  context.mock.method(drawItemTypeIcons, 'get', (weaponType: string) =>
    weaponType === 'sword' ? 'data:image/webp;base64,sword' : undefined,
  )

  assert.deepEqual(resolveDrawItemIcon('genshin', '10000021'), {
    src: 'data:image/webp;base64,amber',
    fallback: false,
  })
  assert.deepEqual(resolveDrawItemIcon('genshin', '', '安柏'), {
    src: 'data:image/webp;base64,amber',
    fallback: false,
  })
  assert.deepEqual(resolveDrawItemIcon('genshin', '', '冷刃'), {
    src: 'data:image/webp;base64,sword',
    fallback: true,
  })
  assert.deepEqual(resolveDrawItemIcon('genshin', '11501'), {
    src: 'data:image/webp;base64,sword',
    fallback: true,
  })
  assert.equal(resolveDrawItemIcon('genshin', '', 'unknown weapon'), undefined)
  assert.equal(resolveDrawItemIcon('star-rail', '', '冷刃'), undefined)
})
