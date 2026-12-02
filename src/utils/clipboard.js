/**
 * Copy code snippet to clipboard.
 * @param {string} text - The code to copy.
 * @returns {Promise<boolean>} whether the text was copied
 */
const copyTextToClipboard = async (text) => {
  if (navigator.clipboard && window.isSecureContext !== false) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch (e) {
      // Fall back below.
    }
  }
  // Fallback for browsers / contexts without the async clipboard API.
  try {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(textarea)
    return ok
  } catch (e) {
    return false
  }
}

export {
  copyTextToClipboard
}
