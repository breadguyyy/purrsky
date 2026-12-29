import {useEffect} from 'react'

import {useNonReactiveCallback} from '#/lib/hooks/useNonReactiveCallback'
import {type ComposerCapture} from './composerCaptureTypes'

function isEditable(element: Element | null) {
  return (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement ||
    element instanceof HTMLSelectElement ||
    (element instanceof HTMLElement && element.isContentEditable)
  )
}

/** Whether something other than the page itself is being used. */
function isElsewhere(input: HTMLElement) {
  const active = document.activeElement
  if (active === input) return false
  return (
    isEditable(active) ||
    !!active?.closest('[role="dialog"], [role="alertdialog"], [role="menu"]')
  )
}

/**
 * Office apps put a picture of the copied text next to the text itself, while
 * a copied image or file comes without any.
 */
function filesOf(data: DataTransfer) {
  const isRichText =
    data.types.includes('text/plain') && data.types.includes('text/html')
  return isRichText ? [] : [...data.files]
}

/**
 * Sends typing and pasting anywhere on the page to the composer, as long as
 * nothing else would take it.
 */
export function useComposerCapture({input, enabled, onFiles}: ComposerCapture) {
  const handleFiles = useNonReactiveCallback(onFiles)

  useEffect(() => {
    if (!enabled) return
    const node = () => input.current as unknown as HTMLElement | null

    const onKeyDown = (event: KeyboardEvent) => {
      const target = node()
      if (!target || event.isComposing || isElsewhere(target)) return
      if (document.activeElement === target) return
      // Other layouts type characters like "@" with AltGr, which is Ctrl+Alt.
      const isShortcut =
        (event.ctrlKey || event.metaKey || event.altKey) &&
        !event.getModifierState('AltGraph')
      // Space scrolls the page and presses buttons.
      if (isShortcut || event.key.length !== 1 || event.key === ' ') return
      // The character goes to whatever has focus once this handler is done.
      target.focus()
      // Keeps single-key shortcuts, like "n" for a new post, from running too.
      event.stopImmediatePropagation()
    }

    const onPaste = (event: ClipboardEvent) => {
      const target = node()
      if (!target || !event.clipboardData || isElsewhere(target)) return
      const files = filesOf(event.clipboardData)
      if (files.length) {
        event.preventDefault()
        target.focus()
        handleFiles(
          files.map(file => ({
            uri: URL.createObjectURL(file),
            name: file.name,
            mimeType: file.type || 'application/octet-stream',
            size: file.size,
          })),
        )
        return
      }
      if (document.activeElement === target) return
      const text = event.clipboardData.getData('text/plain')
      if (!text) return
      event.preventDefault()
      target.focus()
      // Unlike setting the value, this goes through the usual input events.
      document.execCommand('insertText', false, text)
    }

    document.addEventListener('keydown', onKeyDown, true)
    document.addEventListener('paste', onPaste, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      document.removeEventListener('paste', onPaste, true)
    }
  }, [enabled, input, handleFiles])
}
