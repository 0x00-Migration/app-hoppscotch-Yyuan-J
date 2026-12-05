// Shared by the e2e tests of the agent actions and the toolbox (app.e2e.ts keeps its own
// copy of these, as it was the first file). Names are matched in Chinese and English, since
// the page follows the system language; Chinese is written as \uXXXX in the patterns.
import { expect, type AppWindow, type Acde } from 'acdev/test'

export const LOGIN = /^(Login|\u767B\u5F55)$/
export const LOCAL = /^(Continue on this computer|\u5728\u8FD9\u53F0\u7535\u8111\u4E0A\u767B\u5F55)$/
export const PERSONAL = /^(Personal Workspace|\u4E2A\u4EBA\u5DE5\u4F5C\u533A)$/

export const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// A GraphQL request from the page, with the window's own sign-in cookies.
export const gql = async (app: AppWindow, query: string, variables: Record<string, unknown> = {}) => {
  const text = await app.evaluate<string>(
    `fetch('/backend/graphql', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: ${JSON.stringify(JSON.stringify({ query, variables }))} }).then((r) => r.text())`,
  )
  const result = JSON.parse(text)
  if (result.errors) throw new Error(`${query}: ${JSON.stringify(result.errors)}`)
  return result.data
}

export const signIn = async (app: AppWindow) => {
  await expect(app.getByRole('button', { name: LOGIN }).first()).toBeVisible({ timeout: 120000 })
  await app.getByRole('button', { name: LOGIN }).first().click()
  await app.getByText(LOCAL).first().click()
  await expect(app.getByRole('button', { name: PERSONAL }).first()).toBeVisible({ timeout: 30000 })
  // After signing in the page loads the account's data and starts syncing.
  await wait(3000)
}

// Hoppscotch's text fields react to key presses, so type rather than set the value.
export const typeInto = async (app: AppWindow, field: ReturnType<AppWindow['getByRole']>, text: string) => {
  await field.click()
  await app.keyboard.press('Control+a')
  await app.keyboard.type(text)
}

// An action of the app, as the system agent calls it; it fails the test when it fails.
export const action = async (acde: Acde, name: string, args: Record<string, unknown> = {}) => {
  const result: any = await acde.action('hoppscotch', name, args)
  if (!result.ok) throw new Error(`${name}: ${JSON.stringify(result)}`)
  return result.output
}

// An action that must fail, with its error.
export const actionError = async (acde: Acde, name: string, args: Record<string, unknown> = {}) => {
  const result: any = await acde.action('hoppscotch', name, args)
  expect(result.ok).not.toBe(true)
  return result.error ?? result
}
