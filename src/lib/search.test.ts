import { describe, expect, it } from 'vitest'
import { foldSearch } from './search'

describe('foldSearch', () => {
  it('lowercases', () => {
    expect(foldSearch('HAVSÖRN')).toBe('havsorn')
  })

  it('folds the Swedish letters to their base form', () => {
    expect(foldSearch('Havsörn')).toBe('havsorn')
    expect(foldSearch('Ängabäck')).toBe('angaback')
    expect(foldSearch('Åmot')).toBe('amot')
  })

  it('folds accented letters from other languages', () => {
    expect(foldSearch('Motacilla flavissima')).toBe('motacilla flavissima')
    expect(foldSearch('Señor')).toBe('senor')
    expect(foldSearch('Émile')).toBe('emile')
  })

  it('folds letters that have no decomposition', () => {
    expect(foldSearch('Sørensen')).toBe('sorensen')
    expect(foldSearch('Æsir')).toBe('asir')
    expect(foldSearch('Straße')).toBe('strasse')
  })

  it('leaves plain ASCII untouched', () => {
    expect(foldSearch('grey heron 2')).toBe('grey heron 2')
  })

  it('is idempotent', () => {
    expect(foldSearch(foldSearch('Ärtsångare'))).toBe(foldSearch('Ärtsångare'))
  })
})
