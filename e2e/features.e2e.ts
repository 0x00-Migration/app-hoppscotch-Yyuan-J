// The four features the toolbox adds (src/page/toolbox.js, src/tools.js), used from the
// window as a person does: the button at the bottom right, then each tab.
// Each test starts with an empty app data folder.
import { test, expect, type AppWindow } from 'acdev/test'
import { gql, signIn, wait } from './helpers'

const ECHO = 'http://acde.local/backend/dopame/echo'
const SEND = /^(Send|\u53D1\u9001)$/

const openToolbox = async (app: AppWindow, tab: RegExp) => {
  await app.getByRole('button', { name: /Toolbox/ }).click()
  await expect(app.getByRole('region', { name: /Toolbox panel/ })).toBeVisible()
  await app.getByRole('tab', { name: tab }).click()
}

test('1. local echo: a test endpoint on this computer, used from the request bar', async ({ app }) => {
  await signIn(app!)
  await openToolbox(app!, /Echo/)
  // "Try it" sends a GET unless another method is picked, and the echo reports the method
  // and the full address as the caller used it (not the path after the backend's prefix).
  const echoed = async () => JSON.parse((await app!.evaluate<string>(`document.querySelector('#dopame-toolbox pre').textContent`)) || 'null')
  await app!.getByRole('button', { name: /^\u8BD5\u4E00\u4E0B Try it$/ }).click()
  await expect(app!.getByText(/200 OK/).first()).toBeVisible({ timeout: 20000 })
  await expect.poll(async () => (await echoed())?.url, { timeout: 10000 }).toBe('/backend/dopame/echo')
  expect(await echoed()).toMatchObject({ method: 'GET', path: '/backend/dopame/echo', url: '/backend/dopame/echo', query: {} })
  await app!.locator('#echo-method').selectOption('POST')
  await app!.getByRole('button', { name: /^\u8BD5\u4E00\u4E0B Try it$/ }).click()
  await expect.poll(async () => (await echoed())?.method, { timeout: 10000 }).toBe('POST')
  expect(await echoed()).toMatchObject({ path: '/backend/dopame/echo', json: { hello: 'dopame' } })
  await app!.locator('#echo-method').selectOption('GET')
  // A status other than 200 makes the address a test of how the client handles errors.
  await app!.locator('#echo-status').selectOption('404')
  await expect(app!.getByRole('textbox', { name: /Echo URL/ })).toHaveValue(`${ECHO}?status=404`)
  await app!.getByRole('button', { name: /^\u8BD5\u4E00\u4E0B Try it$/ }).click()
  await expect(app!.getByText(/404 Not Found/).first()).toBeVisible({ timeout: 20000 })
  expect(await echoed()).toMatchObject({ method: 'GET', path: '/backend/dopame/echo', url: '/backend/dopame/echo?status=404', query: { status: '404' } })

  // "Use in request bar" puts the address in Hoppscotch's own URL bar; Send then gets the 404.
  await app!.getByRole('button', { name: /Use in request bar/ }).click()
  await expect(app!.getByText(/Put in the request bar/)).toBeVisible()
  await app!.getByRole('button', { name: /Toolbox/ }).click() // close the panel
  await app!.getByRole('button', { name: SEND }).first().click()
  await expect(app!.getByText(/404\s*\u2022\s*Not Found/).first()).toBeVisible({ timeout: 20000 })
}, 180000)

test('2. export all collections to Downloads and import them back', async ({ app }) => {
  await signIn(app!)
  const { createRESTRootUserCollection: shop } = await gql(app!, 'mutation { createRESTRootUserCollection(title: "Shop") { id } }')
  await gql(app!, 'mutation($p: ID!) { createRESTChildUserCollection(title: "Orders", parentUserCollectionID: $p) { id } }', { p: shop.id })
  const request = { v: '17', endpoint: `${ECHO}/orders`, name: 'List orders', params: [], headers: [], method: 'GET', auth: { authType: 'inherit', authActive: true }, preRequestScript: '', testScript: '', body: { contentType: null, body: null }, requestVariables: [], description: null, responses: {} }
  await gql(app!, 'mutation($c: ID!, $r: String!) { createRESTUserRequest(collectionID: $c, request: $r, title: "List orders") { id } }', { c: shop.id, r: JSON.stringify(request) })

  await openToolbox(app!, /Export/)
  await app!.getByRole('button', { name: /^导出全部集合 Export all collections$/ }).click()
  await expect(app!.getByText(/Exported 2 collections to downloads\/hoppscotch-collections-/)).toBeVisible({ timeout: 20000 })

  // Delete them, then import the file back.
  await gql(app!, 'mutation($c: ID!) { deleteUserCollection(userCollectionID: $c) }', { c: shop.id })
  expect((await gql(app!, '{ rootRESTUserCollections { id } }')).rootRESTUserCollections).toHaveLength(0)
  await app!.getByRole('button', { name: /^导入所选文件 Import the selected file$/ }).click()
  await expect(app!.getByText(/Imported 2 collections/)).toBeVisible({ timeout: 20000 })
  const { rootRESTUserCollections } = await gql(app!, '{ rootRESTUserCollections { id title childrenREST { title } requests { title request } } }')
  expect(rootRESTUserCollections).toHaveLength(1)
  expect(rootRESTUserCollections[0].title).toBe('Shop')
  expect(rootRESTUserCollections[0].childrenREST.map((c: any) => c.title)).toEqual(['Orders'])
  expect(JSON.parse(rootRESTUserCollections[0].requests[0].request).endpoint).toBe(`${ECHO}/orders`)
  // and the window shows them again
  await app!.getByRole('button', { name: /Toolbox/ }).click()
  await expect(app!.getByText('Shop', { exact: true }).first()).toBeVisible({ timeout: 15000 })
}, 180000)

test('3. repeat runner: one request many times, with statistics', async ({ app }) => {
  await signIn(app!)
  await gql(app!, 'mutation { createRESTRootUserCollection(title: "Checks") { id } }').then(async ({ createRESTRootUserCollection: c }) => {
    const request = { v: '17', endpoint: `${ECHO}?status=503`, name: 'Flaky', params: [], headers: [{ key: 'x-run', value: 'yes', active: true, description: '' }], method: 'GET', auth: { authType: 'inherit', authActive: true }, preRequestScript: '', testScript: '', body: { contentType: null, body: null }, requestVariables: [], description: null, responses: {} }
    await gql(app!, 'mutation($c: ID!, $r: String!) { createRESTUserRequest(collectionID: $c, request: $r, title: "Flaky") { id } }', { c: c.id, r: JSON.stringify(request) })
  })
  await openToolbox(app!, /Runner/)
  const panel = app!.getByRole('region', { name: /Toolbox panel/ })
  await app!.locator('#run-count').fill('6')
  await app!.locator('#run-gap').fill('0')
  await panel.getByRole('button', { name: /^开始运行 Run$/ }).click()
  await expect(panel.getByText(/Done: 6\/6\s+.*OK: 6\s+.*Failed: 0/)).toBeVisible({ timeout: 30000 })
  await expect(panel.getByText(/Min: \d+ ms\s+.*Avg: \d+ ms\s+.*Max: \d+ ms\s+.*P95: \d+ ms/)).toBeVisible()
  await expect(panel.getByText(/200\u00D76/)).toBeVisible()

  // A saved request can be loaded; this one answers 503, so every run fails.
  await app!.locator('#run-saved').selectOption('0')
  await expect(app!.locator('#run-url')).toHaveValue(`${ECHO}?status=503`)
  await app!.locator('#run-count').fill('3')
  await panel.getByRole('button', { name: /^开始运行 Run$/ }).click()
  await expect(panel.getByText(/Done: 3\/3\s+.*OK: 0\s+.*Failed: 3/)).toBeVisible({ timeout: 30000 })
  await expect(panel.getByText(/503\u00D73/)).toBeVisible()
}, 180000)

test('4. monitors: the backend sends a request on a schedule and keeps the results', async ({ app }) => {
  await signIn(app!)
  await openToolbox(app!, /Monitors/)
  const panel = app!.getByRole('region', { name: /Toolbox panel/ })
  const add = async (name: string, url: string) => {
    await app!.locator('#mon-name').fill(name)
    await app!.locator('#mon-url').fill(url)
    await app!.locator('#mon-every').fill('5')
    await panel.getByRole('button', { name: /^添加监控 Add monitor$/ }).click()
    await expect(panel.getByText(name, { exact: true })).toBeVisible({ timeout: 10000 })
  }
  await add('Echo up', ECHO)
  await add('Echo down', `${ECHO}?status=500`)

  await panel.getByRole('button', { name: /Check now Echo up/ }).click()
  await expect(panel.getByText(/UP \u00B7 200 \u00B7 \d+ ms/)).toBeVisible({ timeout: 15000 })
  await panel.getByRole('button', { name: /Check now Echo down/ }).click()
  await expect(panel.getByText(/DOWN \u00B7 500 \u00B7 \d+ ms/)).toBeVisible({ timeout: 15000 })

  // Nobody clicked again, yet the backend keeps checking every 5 seconds.
  await expect(panel.getByText(/Uptime 100% \(([3-9]|\d\d)\)/)).toBeVisible({ timeout: 40000 })
  const { monitors } = JSON.parse(await app!.evaluate<string>(`fetch('/backend/dopame/monitors').then((r) => r.text())`))
  expect(monitors.map((m: any) => m.name)).toEqual(['Echo up', 'Echo down'])
  expect(monitors[0].results.length).toBeGreaterThanOrEqual(3)
  expect(monitors[1].uptime).toBe(0)

  await panel.getByRole('button', { name: /Delete Echo down/ }).click()
  await expect(panel.getByText('Echo down', { exact: true })).toHaveCount(0)
  await wait(500)
  expect(JSON.parse(await app!.evaluate<string>(`fetch('/backend/dopame/monitors').then((r) => r.text())`)).monitors).toHaveLength(1)
}, 180000)
