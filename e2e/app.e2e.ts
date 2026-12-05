// End-to-end tests in the real Dopame runtime (acdev test), one per core function of the
// contest's list. Each test starts with an empty app data folder, so each also covers a
// first start (the backend sets itself up, exits and is started again by the runtime).
//
// A single-app test session cannot open a second window, so "the other window" is played
// by a second client of the same backend: GraphQL requests the page makes itself, exactly
// what a second Hoppscotch window sends. The page must show their changes without a reload.
import { test, expect, type AppWindow } from 'acdev/test'

const LOGIN = /^(Login|\u767B\u5F55)$/
const LOCAL = /^(Continue on this computer|\u5728\u8FD9\u53F0\u7535\u8111\u4E0A\u767B\u5F55)$/
const PERSONAL = /^(Personal Workspace|\u4E2A\u4EBA\u5DE5\u4F5C\u533A)$/

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// A GraphQL request from the page, with the window's own sign-in cookies.
const gql = async (app: AppWindow, query: string, variables: Record<string, unknown> = {}) => {
  const text = await app.evaluate<string>(
    `fetch('/backend/graphql', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: ${JSON.stringify(JSON.stringify({ query, variables }))} }).then((r) => r.text())`,
  )
  const result = JSON.parse(text)
  if (result.errors) throw new Error(`${query}: ${JSON.stringify(result.errors)}`)
  return result.data
}

const signIn = async (app: AppWindow) => {
  await expect(app.getByRole('button', { name: LOGIN }).first()).toBeVisible({ timeout: 120000 })
  await app.getByRole('button', { name: LOGIN }).first().click()
  await app.getByText(LOCAL).first().click()
  await expect(app.getByRole('button', { name: PERSONAL }).first()).toBeVisible({ timeout: 30000 })
  // After signing in the page loads the account's data and starts syncing; a person's
  // first action comes later than a test's, so give it that moment.
  await wait(3000)
}

// Hoppscotch's text fields react to key presses, so type rather than set the value.
const typeInto = async (app: AppWindow, field: ReturnType<AppWindow['getByRole']>, text: string) => {
  await field.click()
  await app.keyboard.press('Control+a')
  await app.keyboard.type(text)
}

const newCollection = async (app: AppWindow, title: string) => {
  await app.getByRole('button', { name: /^(New|\u65B0\u5EFA)$/ }).first().click()
  await typeInto(app, app.getByRole('dialog').getByRole('textbox').first(), title)
  await app.keyboard.press('Enter')
  await expect(app.getByText(title, { exact: true }).first()).toBeVisible({ timeout: 15000 })
  await wait(3000) // the page saves it to the backend and learns its id
}

const REQUEST = (name: string, endpoint: string, responses: Record<string, unknown> = {}) => ({
  v: '17', endpoint, name, params: [], headers: [], method: 'GET',
  auth: { authType: 'inherit', authActive: true }, preRequestScript: '', testScript: '',
  body: { contentType: null, body: null }, requestVariables: [], description: null, responses,
})

test('1. signs in on this computer, and the sign-in is kept for every window', async ({ app }) => {
  await signIn(app!)
  const me = await gql(app!, '{ me { email isAdmin } }')
  expect(me.me.email).toBe('you@dopame.local')
  // A window that opens later starts by renewing the sign-in from the app's cookies, which
  // all windows of the app share (auth/refresh, then auth/verify-token). acdev test keeps
  // storage in memory and app.reload() starts the app anew, so call what such a window calls.
  const status = (path: string) => app!.evaluate<number>(`fetch('/backend/v1/auth/${path}', { credentials: 'include' }).then((r) => r.status)`)
  expect(await status('refresh')).toBe(200)
  expect(await status('verify-token')).toBe(200)
  const again = await gql(app!, '{ me { email } }')
  expect(again.me.email).toBe('you@dopame.local')
  await expect(app!.getByRole('button', { name: LOGIN })).toHaveCount(0)
}, 180000)

test('2. a collection and a saved request reach the other window without a refresh', async ({ app }) => {
  await signIn(app!)
  await newCollection(app!, 'Shop API')
  const { rootRESTUserCollections } = await gql(app!, '{ rootRESTUserCollections { id title } }')
  expect(rootRESTUserCollections.map((c: any) => c.title)).toEqual(['Shop API'])

  // The other window saves a request into it and adds a collection of its own.
  const collectionID = rootRESTUserCollections[0].id
  await gql(app!, 'mutation($c: ID!, $r: String!, $t: String!) { createRESTUserRequest(collectionID: $c, request: $r, title: $t) { id } }', {
    c: collectionID, r: JSON.stringify(REQUEST('List products', 'https://echo.hoppscotch.io/products')), t: 'List products',
  })
  // The only collection is shown open, so the request appears in it as it arrives.
  await expect(app!.getByText(/List products/).first()).toBeVisible({ timeout: 15000 })
  await gql(app!, 'mutation { createRESTRootUserCollection(title: "From the other window") { id } }')
  await expect(app!.getByText('From the other window', { exact: true }).first()).toBeVisible({ timeout: 15000 })
  await expect(app!.getByText(/List products/).first()).toBeVisible()
}, 180000)

test('3. a team workspace keeps its own collections', async ({ app }) => {
  await signIn(app!)
  await app!.getByRole('button', { name: PERSONAL }).first().click()
  await app!.getByRole('button', { name: /^(Create new workspace|\u521B\u5EFA\u65B0\u5DE5\u4F5C\u533A)$/ }).first().click()
  await typeInto(app!, app!.getByRole('dialog').getByRole('textbox').first(), 'Backend team')
  await app!.keyboard.press('Enter')
  await expect(app!.getByRole('button', { name: /^Backend team$/ }).first()).toBeVisible({ timeout: 20000 })
  await newCollection(app!, 'Team API')

  // Back in the personal workspace the team's collection is not there ...
  await app!.getByRole('button', { name: /^Backend team$/ }).first().click()
  await app!.getByRole('menuitem', { name: PERSONAL }).first().click()
  await expect(app!.getByRole('button', { name: PERSONAL }).first()).toBeVisible()
  await wait(1500)
  await expect(app!.getByText('Team API', { exact: true })).toHaveCount(0)
  // ... and in the team again it is.
  await app!.getByRole('button', { name: PERSONAL }).first().click()
  await app!.getByRole('menuitem', { name: /^Backend team/ }).first().click()
  await expect(app!.getByText('Team API', { exact: true }).first()).toBeVisible({ timeout: 15000 })
  const { myTeams } = await gql(app!, '{ myTeams { name } }')
  expect(myTeams.map((t: any) => t.name)).toEqual(['Backend team'])
}, 180000)

test('4. a mock server answers with a saved example and logs the call', async ({ app }) => {
  await signIn(app!)
  const example = {
    name: 'Ada', status: 'OK', code: 200, headers: [{ key: 'content-type', value: 'application/json' }],
    body: JSON.stringify({ id: 1, name: 'Ada Lovelace' }),
    originalRequest: { v: '6', name: 'Get user', method: 'GET', endpoint: '<<mockUrl>>/users/1', headers: [], params: [], body: { contentType: null, body: null }, auth: { authType: 'inherit', authActive: true }, requestVariables: [] },
  }
  const { createRESTRootUserCollection: collection } = await gql(app!, 'mutation { createRESTRootUserCollection(title: "Users") { id } }')
  await gql(app!, 'mutation($c: ID!, $r: String!, $t: String!) { createRESTUserRequest(collectionID: $c, request: $r, title: $t) { id } }', {
    c: collection.id, r: JSON.stringify(REQUEST('Get user', '<<mockUrl>>/users/1', { Ada: example })), t: 'Get user',
  })
  const { createMockServer: mock } = await gql(app!, 'mutation($i: CreateMockServerInput!) { createMockServer(input: $i) { id serverUrlPathBased } }', {
    i: { name: 'Users mock', collectionID: collection.id, workspaceType: 'USER', isPublic: true },
  })
  expect(mock.serverUrlPathBased).toMatch(/^http:\/\/acde\.local\/backend\/mock\/[\w-]+$/)

  // Send it from the request editor, as a person does.
  const url = app!.getByRole('textbox', { name: /Enter a URL|\u8F93\u5165 URL/ }).first()
  await typeInto(app!, url, `${mock.serverUrlPathBased}/users/1`)
  await app!.getByRole('button', { name: /^(Send|\u53D1\u9001)$/ }).first().click()
  await expect(app!.getByText(/200\s*\u2022\s*OK/).first()).toBeVisible({ timeout: 20000 })
  await expect(app!.getByText('"Ada Lovelace"').first()).toBeVisible({ timeout: 10000 })

  const { mockServerLogs } = await gql(app!, 'query($m: ID!) { mockServerLogs(mockServerID: $m) { requestMethod requestPath responseStatus } }', { m: mock.id })
  expect(mockServerLogs).toHaveLength(1)
  expect(mockServerLogs[0]).toMatchObject({ requestMethod: 'GET', responseStatus: 200 })
  expect(mockServerLogs[0].requestPath).toMatch(/\/users\/1$/)
}, 180000)

test('5. history and environment variables are kept after signing out and in', async ({ app }) => {
  await signIn(app!)
  await app!.getByRole('button', { name: /^(Send|\u53D1\u9001)$/ }).first().click()
  await expect(app!.getByText(/200\s*\u2022\s*OK/).first()).toBeVisible({ timeout: 20000 })
  await gql(app!, 'mutation($n: String!, $v: String!) { createUserEnvironment(name: $n, variables: $v) { id } }', {
    n: 'Staging', v: JSON.stringify([{ key: 'baseUrl', initialValue: 'https://staging.example.com', currentValue: 'https://staging.example.com', secret: false }]),
  })
  await expect.poll(async () => (await gql(app!, '{ me { RESTHistory { id } } }')).me.RESTHistory.length, { timeout: 15000 }).toBeGreaterThan(0)

  // Sign out (the same request the account menu's "Logout" sends), then sign in again.
  await app!.evaluate(`fetch('/backend/v1/auth/logout', { credentials: 'include' }).then((r) => r.status)`)
  await app!.reload()
  await signIn(app!)
  const { me } = await gql(app!, '{ me { RESTHistory { request } environments { name variables } } }')
  expect(JSON.parse(me.RESTHistory[0].request).endpoint).toBe('https://echo.hoppscotch.io')
  expect(me.environments.map((e: any) => e.name)).toEqual(['Staging'])
  expect(JSON.parse(me.environments[0].variables)[0].key).toBe('baseUrl')

  await app!.getByRole('button', { name: /^(History|\u5386\u53F2)$/ }).first().click()
  await expect(app!.getByText('https://echo.hoppscotch.io').first()).toBeVisible({ timeout: 15000 })
  await app!.getByRole('button', { name: /^(Environments|\u73AF\u5883)$/ }).first().click()
  await expect(app!.getByText('Staging', { exact: true }).first()).toBeVisible({ timeout: 15000 })
}, 180000)
