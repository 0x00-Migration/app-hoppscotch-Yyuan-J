// Every visible button, link and field of the main screen has a name (the contest's agent reads
// the window through its accessibility tree: a control named "button" or with no name cannot
// be told apart). src/page/a11y.js gives the icon-only buttons the text of their tooltip.
import { test, expect } from 'acdev/test'
import { signIn, wait } from './helpers'

const SCAN = `(() => {
  const named = (el) => {
    const label = (el.getAttribute('aria-label') || '').trim()
    if (label && label.toLowerCase() !== 'button') return true
    if ((el.getAttribute('aria-labelledby') || '').trim()) return true
    if ((el.getAttribute('title') || '').trim()) return true
    if ((el.textContent || '').trim()) return true
    if (el.labels && [...el.labels].some((l) => (l.textContent || '').trim())) return true
    if ((el.getAttribute('placeholder') || '').trim()) return true
    return !!el.querySelector('img[alt]:not([alt=""]), svg title')
  }
  const visible = (el) => {
    const r = el.getBoundingClientRect()
    const s = getComputedStyle(el)
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0'
  }
  const bad = []
  for (const el of document.querySelectorAll('button, [role="button"], a[href], input:not([type="hidden"]), textarea, select')) {
    if (!visible(el) || named(el)) continue
    bad.push(el.tagName.toLowerCase() + ' ' + (el.className || '').toString().slice(0, 60) + ' | ' + el.outerHTML.slice(0, 500))
  }
  return JSON.stringify(bad)
})()`

test('every visible control of the main screen has a name', async ({ app }) => {
  await signIn(app!)
  await wait(3000) // the page script names the icon buttons shortly after they appear
  const bad: string[] = JSON.parse(await app!.evaluate<string>(SCAN))
  expect(bad, `controls without a name:\n${bad.join('\n')}`).toEqual([])
  // None of the buttons is still called just "button".
  const generic = await app!.evaluate<number>(`[...document.querySelectorAll('button')].filter((b) => (b.getAttribute('aria-label') || '').toLowerCase() === 'button').length`)
  expect(generic).toBe(0)
})
