import { test } from 'node:test'
import assert from 'node:assert/strict'
import { listItemSong, parseDjText } from './dj-text.ts'

test('DJ text splits into paragraphs at line breaks', () => {
  assert.deepEqual(parseDjText('First thought.\n\nSecond thought.\nThird line.'), [
    { kind: 'p', spans: [{ text: 'First thought.' }] },
    { kind: 'p', spans: [{ text: 'Second thought.' }] },
    { kind: 'p', spans: [{ text: 'Third line.' }] },
  ])
})

test('DJ text turns dash, star, bullet and numbered lines into lists', () => {
  assert.deepEqual(parseDjText('Cameos:\n- Oli Sykes\n* Pete Wentz\n• Andrew W.K.\nWhat an era.'), [
    { kind: 'p', spans: [{ text: 'Cameos:' }] },
    {
      kind: 'ul',
      items: [[{ text: 'Oli Sykes' }], [{ text: 'Pete Wentz' }], [{ text: 'Andrew W.K.' }]],
    },
    { kind: 'p', spans: [{ text: 'What an era.' }] },
  ])
  assert.deepEqual(parseDjText('1. Intro\n2) Riff'), [
    { kind: 'ol', items: [[{ text: 'Intro' }], [{ text: 'Riff' }]] },
  ])
})

test('a run of three or more inline bullets becomes a list after its lead-in', () => {
  assert.deepEqual(parseDjText('The cameos: Oli Sykes • Pete Wentz • Andrew W.K.'), [
    { kind: 'p', spans: [{ text: 'The cameos:' }] },
    {
      kind: 'ul',
      items: [[{ text: 'Oli Sykes' }], [{ text: 'Pete Wentz' }], [{ text: 'Andrew W.K.' }]],
    },
  ])
  // Two items are just a sentence.
  assert.deepEqual(parseDjText('Riffs • breakdowns'), [
    { kind: 'p', spans: [{ text: 'Riffs • breakdowns' }] },
  ])
})

test('**bold** becomes emphasis and nothing is ever treated as HTML', () => {
  assert.deepEqual(parseDjText('Now **that** is <b>heavy</b>'), [
    {
      kind: 'p',
      spans: [{ text: 'Now ' }, { text: 'that', bold: true }, { text: ' is <b>heavy</b>' }],
    },
  ])
  assert.deepEqual(parseDjText('  \n\n '), [])
})

test('*single asterisks* become italics, as for an album title', () => {
  assert.deepEqual(parseDjText('Off their album *What Separates Me from You*. **Huge**.'), [
    {
      kind: 'p',
      spans: [
        { text: 'Off their album ' },
        { text: 'What Separates Me from You', italic: true },
        { text: '. ' },
        { text: 'Huge', bold: true },
        { text: '.' },
      ],
    },
  ])
  // A lone asterisk is left as it is.
  assert.deepEqual(parseDjText('5 * 3 riffs'), [{ kind: 'p', spans: [{ text: '5 * 3 riffs' }] }])
})

test('a list item is a song only when written as "Song" – Artist or "Song" by Artist', () => {
  const song = (text: string) => listItemSong([{ text }])
  assert.deepEqual(song('"Sound of Truth" – As I Lay Dying'), {
    title: 'Sound of Truth',
    artist: 'As I Lay Dying',
  })
  assert.deepEqual(song('“Bring Me the Horizon” — Oli Sykes'), {
    title: 'Bring Me the Horizon',
    artist: 'Oli Sykes',
  })
  assert.deepEqual(song('"Chunk! No, Captain Chunk!" by Captain Chunk (2013)'), {
    title: 'Chunk! No, Captain Chunk!',
    artist: 'Captain Chunk',
  })
  assert.deepEqual(song('"Blackhole" - Lydia'), { title: 'Blackhole', artist: 'Lydia' })
  // People, bands and albums are not songs.
  assert.equal(song('Oli Sykes – Bring Me the Horizon'), null)
  assert.equal(song('The Devil Wears Prada'), null)
  assert.equal(listItemSong([{ text: 'What Separates Me from You', italic: true }]), null)
  assert.equal(
    listItemSong([
      { text: 'What Separates Me from You', italic: true },
      { text: ' – A Day to Remember' },
    ]),
    null,
  )
  assert.equal(song('"Unfinished – nobody'), null)
})
