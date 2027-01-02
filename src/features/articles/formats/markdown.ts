import {
  type ArticleBlock,
  type ArticleListItem,
  type InlineMark,
  type InlineSpan,
} from '../types'
import {spansToPlaintext} from './facets'

const INLINE_TOKEN_RE =
  /(\*\*[^*]+\*\*|\*[^*\n]+\*|~~[^~]+~~|`[^`\n]+`|\[[^\]]+\]\([^)\s]+\))/g

function parseInlineMarkdown(text: string): InlineSpan[] {
  if (!text) return []
  const spans: InlineSpan[] = []
  let lastIndex = 0
  INLINE_TOKEN_RE.lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = INLINE_TOKEN_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      spans.push({text: text.slice(lastIndex, match.index)})
    }
    const token = match[0]
    if (token.startsWith('**') && token.endsWith('**')) {
      spans.push({text: token.slice(2, -2), marks: ['bold']})
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      spans.push({text: token.slice(2, -2), marks: ['strikethrough']})
    } else if (token.startsWith('*') && token.endsWith('*')) {
      spans.push({text: token.slice(1, -1), marks: ['italic']})
    } else if (token.startsWith('`') && token.endsWith('`')) {
      spans.push({text: token.slice(1, -1), marks: ['code']})
    } else if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(token)
      if (linkMatch) {
        spans.push({text: linkMatch[1], link: linkMatch[2]})
      } else {
        spans.push({text: token})
      }
    } else {
      spans.push({text: token})
    }
    lastIndex = match.index + token.length
  }

  if (lastIndex < text.length) {
    spans.push({text: text.slice(lastIndex)})
  }
  return spans
}

/**
 * Lightweight CommonMark/GFM parser covering headings, fenced code blocks,
 * blockquotes, ordered/unordered lists, horizontal rules, standalone images,
 * and inline bold/italic/strikethrough/code/links.
 */
export function markdownToBlocks(markdown: string): ArticleBlock[] {
  const normalized = markdown.replace(/\r\n/g, '\n')
  const lines = normalized.split('\n')
  const blocks: ArticleBlock[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    if (!trimmed) {
      i++
      continue
    }

    // Fenced code block
    const fenceMatch = /^```(\S*)\s*$/.exec(trimmed)
    if (fenceMatch) {
      const language = fenceMatch[1] || undefined
      const codeLines: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i])
        i++
      }
      if (i < lines.length) i++
      blocks.push({kind: 'code', code: codeLines.join('\n'), language})
      continue
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({kind: 'hr'})
      i++
      continue
    }

    // Heading
    const headingMatch = /^(#{1,4})\s+(.*)$/.exec(trimmed)
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4
      blocks.push({kind: 'heading', level, spans: parseInlineMarkdown(headingMatch[2])})
      i++
      continue
    }

    // Standalone image
    const imageMatch = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(trimmed)
    if (imageMatch) {
      blocks.push({
        kind: 'image',
        alt: imageMatch[1],
        src: imageMatch[2],
      })
      i++
      continue
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = []
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''))
        i++
      }
      blocks.push({
        kind: 'blockquote',
        spans: parseInlineMarkdown(quoteLines.join(' ')),
      })
      continue
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: ArticleListItem[] = []
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        const rawItem = lines[i].trim().replace(/^[-*+]\s+/, '')
        const taskMatch = /^\[( |x|X)\]\s+(.*)$/.exec(rawItem)
        if (taskMatch) {
          items.push({
            checked: taskMatch[1].toLowerCase() === 'x',
            spans: parseInlineMarkdown(taskMatch[2]),
          })
        } else {
          items.push({spans: parseInlineMarkdown(rawItem)})
        }
        i++
      }
      blocks.push({kind: 'list', ordered: false, items})
      continue
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: ArticleListItem[] = []
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        const rawItem = lines[i].trim().replace(/^\d+\.\s+/, '')
        items.push({spans: parseInlineMarkdown(rawItem)})
        i++
      }
      blocks.push({kind: 'list', ordered: true, items})
      continue
    }

    // Paragraph (consume contiguous non-block lines)
    const paraLines: string[] = []
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,4}\s+|```|>|[-*+]\s+|\d+\.\s+|(-{3,}|\*{3,}|_{3,})$|!\[[^\]]*\]\([^)\s]+\)$)/.test(
        lines[i].trim(),
      )
    ) {
      paraLines.push(lines[i].trim())
      i++
    }
    if (paraLines.length > 0) {
      blocks.push({
        kind: 'paragraph',
        spans: parseInlineMarkdown(paraLines.join(' ')),
      })
    } else {
      i++
    }
  }

  return blocks
}

function wrapMark(text: string, mark: InlineMark): string {
  switch (mark) {
    case 'bold':
      return `**${text}**`
    case 'italic':
      return `*${text}*`
    case 'strikethrough':
      return `~~${text}~~`
    case 'code':
      return `\`${text}\``
    case 'underline':
    case 'highlight':
      return text
  }
}

function spansToMarkdown(spans: readonly InlineSpan[]): string {
  return spans
    .map(span => {
      let out = span.text
      if (span.marks) {
        for (const mark of span.marks) {
          out = wrapMark(out, mark)
        }
      }
      if (span.link) {
        out = `[${out}](${span.link})`
      }
      return out
    })
    .join('')
}

export function blocksToMarkdown(blocks: readonly ArticleBlock[]): string {
  const sections: string[] = []
  for (const block of blocks) {
    switch (block.kind) {
      case 'heading':
        sections.push(`${'#'.repeat(block.level)} ${spansToMarkdown(block.spans)}`)
        break
      case 'paragraph':
        sections.push(spansToMarkdown(block.spans))
        break
      case 'blockquote':
        sections.push(`> ${spansToMarkdown(block.spans)}`)
        break
      case 'callout':
        sections.push(
          `> ${block.title ? `**${block.title}** — ` : ''}${spansToMarkdown(block.spans)}`,
        )
        break
      case 'code':
        sections.push(`\`\`\`${block.language ?? ''}\n${block.code}\n\`\`\``)
        break
      case 'list':
        sections.push(
          block.items
            .map((item, idx) => {
              const prefix = block.ordered
                ? `${idx + 1}. `
                : typeof item.checked === 'boolean'
                  ? item.checked
                    ? '- [x] '
                    : '- [ ] '
                  : '- '
              return `${prefix}${spansToMarkdown(item.spans)}`
            })
            .join('\n'),
        )
        break
      case 'hr':
        sections.push('---')
        break
      case 'image':
        sections.push(`![${block.alt}](${block.src})`)
        break
      case 'website':
        sections.push(`[${block.title || block.uri}](${block.uri})`)
        break
      case 'bskyPost':
        sections.push(block.uri)
        break
      case 'unknown':
        if (block.fallbackText) sections.push(block.fallbackText)
        break
    }
  }
  return sections.join('\n\n')
}

export function blocksToPlaintext(blocks: readonly ArticleBlock[]): string {
  const lines: string[] = []
  for (const block of blocks) {
    switch (block.kind) {
      case 'heading':
      case 'paragraph':
      case 'blockquote':
        lines.push(spansToPlaintext(block.spans))
        break
      case 'callout':
        lines.push(
          `${block.title ? `${block.title}: ` : ''}${spansToPlaintext(block.spans)}`,
        )
        break
      case 'code':
        lines.push(block.code)
        break
      case 'list':
        for (const item of block.items) {
          lines.push(spansToPlaintext(item.spans))
        }
        break
      case 'website':
        lines.push(block.title || block.uri)
        break
      case 'unknown':
        if (block.fallbackText) lines.push(block.fallbackText)
        break
      case 'hr':
      case 'image':
      case 'bskyPost':
        break
    }
  }
  return lines.filter(Boolean).join('\n\n')
}

export function estimateReadingMinutes(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.ceil(words / 220))
}
