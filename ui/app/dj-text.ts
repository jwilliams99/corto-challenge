// Formats a DJ chat message for easy reading: paragraphs at line breaks,
// lists from dash, star, bullet or numbered lines (and from a run of inline
// " • " bullets), **bold** and *italic* emphasis. The result is plain data rendered as
// React text, so nothing in a message is ever treated as HTML.

export type DjSpan = { text: string; bold?: true; italic?: true }
export type DjBlock = { kind: 'p'; spans: DjSpan[] } | { kind: 'ul' | 'ol'; items: DjSpan[][] }

const BULLET = /^\s*[-*•]\s+(.*)$/
const NUMBERED = /^\s*\d{1,2}[.)]\s+(.*)$/
const INLINE_BULLET = /\s+•\s+/

function spans(text: string): DjSpan[] {
  const out: DjSpan[] = []
  // **bold** first, then *italic* (not across spaces at its edges).
  const pattern = /\*\*(.+?)\*\*|\*(\S(?:[^*]*\S)?)\*/g
  let last = 0
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) out.push({ text: text.slice(last, match.index) })
    out.push(
      match[1] !== undefined ? { text: match[1], bold: true } : { text: match[2], italic: true },
    )
    last = match.index + match[0].length
  }
  if (last < text.length) out.push({ text: text.slice(last) })
  return out
}

export function parseDjText(text: string): DjBlock[] {
  const blocks: DjBlock[] = []
  const addItem = (kind: 'ul' | 'ol', item: string) => {
    const previous = blocks.at(-1)
    if (previous && previous.kind === kind) previous.items.push(spans(item.trim()))
    else blocks.push({ kind, items: [spans(item.trim())] })
  }
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const bullet = BULLET.exec(line)
    if (bullet) {
      addItem('ul', bullet[1])
      continue
    }
    const numbered = NUMBERED.exec(line)
    if (numbered) {
      addItem('ol', numbered[1])
      continue
    }
    const parts = line.split(INLINE_BULLET)
    if (parts.length >= 3) {
      // A lead-in ending with a colon ("The cameos: A • B • C") stays a
      // paragraph above the list.
      const colon = parts[0].lastIndexOf(': ')
      if (colon >= 0) {
        blocks.push({ kind: 'p', spans: spans(parts[0].slice(0, colon + 1)) })
        parts[0] = parts[0].slice(colon + 2)
      }
      for (const part of parts) addItem('ul', part)
      continue
    }
    blocks.push({ kind: 'p', spans: spans(line) })
  }
  return blocks
}

export type DjListSong = { title: string; artist: string }

// "Song" – Artist, “Song” — Artist or "Song" by Artist: only a quoted title
// counts, so people, bands and *albums* (italics) never look like songs. A
// trailing "(2013)" or similar note after the artist is dropped.
const LISTED_SONG = /^["“]([^"“”]{1,255})["”]\s*(?:[-–—]|by)\s+(.+?)(?:\s*\([^)]*\))?$/u

export function listItemSong(spans: DjSpan[]): DjListSong | null {
  if (spans.some((span) => span.italic)) return null
  const match = LISTED_SONG.exec(
    spans
      .map((span) => span.text)
      .join('')
      .trim(),
  )
  if (!match) return null
  const title = match[1].trim()
  const artist = match[2].trim()
  return title && artist && artist.length <= 255 ? { title, artist } : null
}
