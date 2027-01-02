import {
  type ArticleBlock,
  type ConversionIssue,
  type StandardFormat,
} from '../types'
import {spansToTextAndFacets} from './facets'
import {blocksToMarkdown} from './markdown'
import {extractBlobCid} from './parse'

function emitLeafletBlocks(
  blocks: readonly ArticleBlock[],
  issues: ConversionIssue[],
): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = []

  const wrap = (block: Record<string, unknown>) => ({
    $type: 'pub.leaflet.pages.linearDocument#block',
    block,
  })

  for (const block of blocks) {
    switch (block.kind) {
      case 'paragraph': {
        const res = spansToTextAndFacets(block.spans, 'leaflet')
        issues.push(...res.issues)
        out.push(
          wrap({
            $type: 'pub.leaflet.blocks.text',
            plaintext: res.plaintext,
            ...(res.facets.length > 0 ? {facets: res.facets} : {}),
          }),
        )
        break
      }
      case 'heading': {
        const res = spansToTextAndFacets(block.spans, 'leaflet')
        issues.push(...res.issues)
        out.push(
          wrap({
            $type: 'pub.leaflet.blocks.header',
            level: block.level,
            plaintext: res.plaintext,
            ...(res.facets.length > 0 ? {facets: res.facets} : {}),
          }),
        )
        break
      }
      case 'blockquote': {
        const res = spansToTextAndFacets(block.spans, 'leaflet')
        issues.push(...res.issues)
        out.push(
          wrap({
            $type: 'pub.leaflet.blocks.blockquote',
            plaintext: res.plaintext,
            ...(res.facets.length > 0 ? {facets: res.facets} : {}),
          }),
        )
        break
      }
      case 'callout': {
        issues.push({
          severity: 'lossy',
          blockKind: 'callout',
          message: 'Leaflet converts callouts into blockquotes',
        })
        const res = spansToTextAndFacets(block.spans, 'leaflet')
        issues.push(...res.issues)
        out.push(
          wrap({
            $type: 'pub.leaflet.blocks.blockquote',
            plaintext: block.title
              ? `${block.title}: ${res.plaintext}`
              : res.plaintext,
          }),
        )
        break
      }
      case 'code': {
        out.push(
          wrap({
            $type: 'pub.leaflet.blocks.code',
            plaintext: block.code,
            ...(block.language ? {language: block.language} : {}),
          }),
        )
        break
      }
      case 'list': {
        const listType = block.ordered
          ? 'pub.leaflet.blocks.orderedList'
          : 'pub.leaflet.blocks.unorderedList'
        const itemType = `${listType}#listItem`
        out.push(
          wrap({
            $type: listType,
            children: block.items.map(item => {
              const res = spansToTextAndFacets(item.spans, 'leaflet')
              issues.push(...res.issues)
              return {
                $type: itemType,
                content: {
                  $type: 'pub.leaflet.blocks.text',
                  plaintext: res.plaintext,
                  ...(res.facets.length > 0 ? {facets: res.facets} : {}),
                },
              }
            }),
          }),
        )
        break
      }
      case 'hr':
        out.push(wrap({$type: 'pub.leaflet.blocks.horizontalRule'}))
        break
      case 'image':
        if (block.blob) {
          out.push(
            wrap({
              $type: 'pub.leaflet.blocks.image',
              image: block.blob,
              alt: block.alt,
              ...(block.aspectRatio ? {aspectRatio: block.aspectRatio} : {}),
            }),
          )
        } else {
          issues.push({
            severity: 'lossy',
            blockKind: 'image',
            message: 'External image URLs without a PDS blob are emitted as links on Leaflet',
          })
          out.push(
            wrap({
              $type: 'pub.leaflet.blocks.website',
              src: block.src,
              title: block.alt || block.src,
            }),
          )
        }
        break
      case 'website':
        out.push(
          wrap({
            $type: 'pub.leaflet.blocks.website',
            src: block.uri,
            ...(block.title ? {title: block.title} : {}),
            ...(block.description ? {description: block.description} : {}),
          }),
        )
        break
      case 'bskyPost':
        out.push(
          wrap({
            $type: 'pub.leaflet.blocks.bskyPost',
            postRef: {
              uri: block.uri,
              ...(block.cid ? {cid: block.cid} : {}),
            },
          }),
        )
        break
      case 'unknown':
        issues.push({
          severity: 'unsupported',
          blockKind: block.type,
          message: `Block type ${block.type} is not supported on Leaflet`,
        })
        break
    }
  }

  return out
}

function emitPcktOrOffprintItems(
  blocks: readonly ArticleBlock[],
  dialect: 'pckt' | 'offprint',
  issues: ConversionIssue[],
): Array<Record<string, unknown>> {
  const prefix = dialect === 'pckt' ? 'blog.pckt.block' : 'app.offprint.block'
  const items: Array<Record<string, unknown>> = []

  for (const block of blocks) {
    switch (block.kind) {
      case 'paragraph': {
        const res = spansToTextAndFacets(block.spans, dialect)
        issues.push(...res.issues)
        items.push({
          $type: `${prefix}.text`,
          plaintext: res.plaintext,
          ...(res.facets.length > 0 ? {facets: res.facets} : {}),
        })
        break
      }
      case 'heading': {
        const res = spansToTextAndFacets(block.spans, dialect)
        issues.push(...res.issues)
        items.push({
          $type: `${prefix}.heading`,
          level: block.level,
          plaintext: res.plaintext,
          ...(res.facets.length > 0 ? {facets: res.facets} : {}),
        })
        break
      }
      case 'blockquote': {
        const res = spansToTextAndFacets(block.spans, dialect)
        issues.push(...res.issues)
        items.push({
          $type: `${prefix}.blockquote`,
          plaintext: res.plaintext,
          ...(res.facets.length > 0 ? {facets: res.facets} : {}),
        })
        break
      }
      case 'callout': {
        const res = spansToTextAndFacets(block.spans, dialect)
        issues.push(...res.issues)
        if (dialect === 'offprint') {
          items.push({
            $type: 'app.offprint.block.callout',
            ...(block.title ? {title: block.title} : {}),
            plaintext: res.plaintext,
            ...(res.facets.length > 0 ? {facets: res.facets} : {}),
          })
        } else {
          issues.push({
            severity: 'lossy',
            blockKind: 'callout',
            message: 'pckt converts callouts into blockquotes',
          })
          items.push({
            $type: 'blog.pckt.block.blockquote',
            plaintext: block.title
              ? `${block.title}: ${res.plaintext}`
              : res.plaintext,
          })
        }
        break
      }
      case 'code': {
        items.push({
          $type: `${prefix}.codeBlock`,
          plaintext: block.code,
          ...(block.language ? {language: block.language} : {}),
        })
        break
      }
      case 'list': {
        const listType = block.ordered
          ? `${prefix}.orderedList`
          : `${prefix}.bulletList`
        const mappedItems = block.items.map(item => {
          const res = spansToTextAndFacets(item.spans, dialect)
          issues.push(...res.issues)
          if (item.children && item.children.length > 0 && dialect === 'offprint') {
            issues.push({
              severity: 'lossy',
              blockKind: 'list',
              message: 'Offprint list items do not preserve nested lists',
            })
          }
          return {
            $type: `${listType}#listItem`,
            plaintext: res.plaintext,
            ...(res.facets.length > 0 ? {facets: res.facets} : {}),
          }
        })
        items.push({
          $type: listType,
          content: mappedItems,
        })
        break
      }
      case 'hr':
        items.push({$type: `${prefix}.horizontalRule`})
        break
      case 'image': {
        if (dialect === 'pckt') {
          const cid = extractBlobCid(block.blob)
          items.push({
            $type: 'blog.pckt.block.image',
            attrs: {
              alt: block.alt,
              src: cid ? `blob:${cid}` : block.src,
              ...(block.blob ? {blob: block.blob} : {}),
              ...(block.aspectRatio
                ? {
                    naturalWidth: block.aspectRatio.width,
                    naturalHeight: block.aspectRatio.height,
                  }
                : {}),
            },
          })
        } else {
          items.push({
            $type: 'app.offprint.block.image',
            ...(block.blob ? {image: block.blob} : {}),
            alt: block.alt,
            ...(block.aspectRatio ? {aspectRatio: block.aspectRatio} : {}),
          })
          if (!block.blob) {
            issues.push({
              severity: 'unsupported',
              blockKind: 'image',
              message: 'Offprint image blocks require an uploaded PDS blob',
            })
          }
        }
        break
      }
      case 'website':
        items.push({
          $type:
            dialect === 'offprint'
              ? 'app.offprint.block.webBookmark'
              : 'blog.pckt.block.website',
          src: block.uri,
          ...(block.title ? {title: block.title} : {}),
          ...(block.description ? {description: block.description} : {}),
        })
        break
      case 'bskyPost':
        items.push({
          $type:
            dialect === 'offprint'
              ? 'app.offprint.block.blueskyPost'
              : 'blog.pckt.block.blueskyEmbed',
          postRef: {
            uri: block.uri,
            ...(block.cid ? {cid: block.cid} : {}),
          },
        })
        break
      case 'unknown':
        issues.push({
          severity: 'unsupported',
          blockKind: block.type,
          message: `Block type ${block.type} is not supported on ${dialect}`,
        })
        break
    }
  }

  return items
}

/**
 * Emits normalized ArticleBlocks into the target publication's native
 * `site.standard.document.content` format and returns any lossy/unsupported
 * conversion issues.
 */
export function emitStandardContent(
  blocks: readonly ArticleBlock[],
  target: StandardFormat,
): {content: Record<string, unknown>; issues: ConversionIssue[]} {
  const issues: ConversionIssue[] = []

  if (target === 'leaflet') {
    return {
      content: {
        $type: 'pub.leaflet.content',
        pages: [
          {
            $type: 'pub.leaflet.pages.linearDocument',
            blocks: emitLeafletBlocks(blocks, issues),
          },
        ],
      },
      issues,
    }
  }

  if (target === 'pckt') {
    return {
      content: {
        $type: 'blog.pckt.content',
        items: emitPcktOrOffprintItems(blocks, 'pckt', issues),
      },
      issues,
    }
  }

  if (target === 'offprint') {
    return {
      content: {
        $type: 'app.offprint.content',
        items: emitPcktOrOffprintItems(blocks, 'offprint', issues),
      },
      issues,
    }
  }

  // markpub (portable Markdown)
  for (const block of blocks) {
    if (block.kind === 'image' && block.blob) {
      issues.push({
        severity: 'lossy',
        blockKind: 'image',
        message: 'Markpub Markdown references images by URL instead of PDS blob refs',
      })
    } else if (block.kind === 'unknown') {
      issues.push({
        severity: 'unsupported',
        blockKind: block.type,
        message: `Block type ${block.type} may lose structure in Markdown`,
      })
    }
  }

  return {
    content: {
      $type: 'at.markpub.markdown',
      text: {
        $type: 'at.markpub.text',
        markdown: blocksToMarkdown(blocks),
      },
      flavor: 'gfm',
    },
    issues,
  }
}
