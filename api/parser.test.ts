import assert from 'node:assert/strict'
import test from 'node:test'
import { parseEvosAttacksFile, resolveLearnsetReferences } from './parser.js'

test('resolves shared level-up learnsets without copying evolutions', () => {
  const alt = parseEvosAttacksFile(`
GrapidashEvosAttacks:
  dbww EVOLVE_ITEM, FIRE_STONE, RAPIDASH
  db 0
  learnset_of Gponyta
GponytaEvosAttacks:
  dbbw EVOLVE_LEVEL, 30, GRAPIDASH
  db 0
GponytaLearnset:
  dbw 1, POUND
  dbw 7, CONFUSION
  db 0
`, [])
  const other = parseEvosAttacksFile(`
OtherEvosAttacks:
  db 0
  learnset_of Grapidash
`, [])
  resolveLearnsetReferences(new Map([['alt', alt], ['other', other]]))

  const ponyta = alt.get('gponyta')!
  const rapidash = alt.get('grapidash')!
  assert.deepEqual(ponyta.moves, [
    { level: 1, move: 'POUND' },
    { level: 7, move: 'CONFUSION' },
  ])
  assert.deepEqual(rapidash.moves, ponyta.moves)
  assert.deepEqual(other.get('other')!.moves, ponyta.moves)
  assert.equal(rapidash.evolutions[0].to.name, 'rapidash')
  assert.equal(ponyta.evolutions[0].to.name, 'grapidash')
})