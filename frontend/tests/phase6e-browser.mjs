import assert from 'node:assert/strict'
import process from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

const {
  PHASE6E_UI: ui,
  PHASE6E_API: api,
  PHASE6E_MAPS: maps,
  PHASE6E_SCENARIO: scenario,
  PHASE6E_PLAYWRIGHT: modulePath,
} = process.env
for (const base of [ui, api]) assert.equal(new URL(base).hostname, '127.0.0.1')
const { chromium } = await import(pathToFileURL(modulePath).href)
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const originAllowed = (url) => {
  const { origin, hostname } = new URL(url)
  return (
    [ui, api].includes(origin) ||
    /^([a-z]\.)?tile\.openstreetmap\.org$/.test(hostname) ||
    (maps &&
      [
        'maps.googleapis.com',
        'maps.gstatic.com',
        'maps.google.com',
        'fonts.gstatic.com',
        'khms0.googleapis.com',
        'khms1.googleapis.com',
        'khms2.googleapis.com',
        'khms3.googleapis.com',
      ].includes(hostname)) ||
    (maps && /^mt[0-3]\.google\.com$/.test(hostname))
  )
}
const point = { latitude: 13.04, longitude: 80.2, accuracy: 17 }
const log = (label) => process.stdout.write(label + '\n')
const text = (page, value) =>
  page.getByText(value, { exact: typeof value === 'string' })
const button = (page, name) =>
  page.getByRole('button', { name, exact: typeof name === 'string' })

async function role(account, home, gps = true, allowMaps = false) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 940 },
    ...(gps ? { permissions: ['geolocation'], geolocation: point } : {}),
  })
  await context.route('**/*', (route) =>
    originAllowed(route.request().url()) &&
    (allowMaps ||
      !/googleapis|gstatic|google\.com/.test(
        new URL(route.request().url()).hostname,
      ))
      ? route.continue()
      : route.abort(),
  )
  await context.addInitScript(
    ({ gpsEnabled }) => {
      window.phase6eSpoken = []
      // Chrome headless need not have OS voices. Record the real UI's speech request.
      window.speechSynthesis.speak = (speech) =>
        window.phase6eSpoken.push({ text: speech.text, lang: speech.lang })
      if (!gpsEnabled) {
        navigator.geolocation.getCurrentPosition = (_ok, fail) =>
          fail({ code: 1 })
      } else {
        const getPosition = navigator.geolocation.getCurrentPosition.bind(
          navigator.geolocation,
        )
        navigator.geolocation.getCurrentPosition = (ok, fail, options) =>
          getPosition(
            (fix) => {
              window.phase6eLastCapture = fix.timestamp
              ok(fix)
            },
            fail,
            options,
          )
      }
    },
    { gpsEnabled: gps },
  )
  const page = await context.newPage()
  page.setDefaultTimeout(12000)
  const frames = []
  let mapTiles = 0
  const mapErrors = new Set()
  page.on('console', (message) => {
    for (const name of message.text().matchAll(/\b[A-Za-z]+MapError\b/g))
      mapErrors.add(name[0])
  })
  page.on('response', (response) => {
    const url = new URL(response.url())
    if (
      /googleapis\.com$|google\.com$/.test(url.hostname) &&
      response.ok() &&
      /tile|\/vt/i.test(url.pathname)
    )
      mapTiles++
  })
  page.on('websocket', (socket) => {
    socket.on('framereceived', ({ payload }) => {
      try {
        const { event, incident_id, data } = JSON.parse(payload.toString())
        frames.push({ event, incident_id: incident_id ?? data?.incident_id })
      } catch {
        /* ignore non-JSON frames */
      }
    })
  })
  await page.goto(ui + '/login')
  await page
    .getByPlaceholder('Your email address')
    .fill('clv3-' + account + '@example.com')
  await page.getByLabel('Password').fill('local-browser-fixture')
  await page.locator('form button[type=submit]').click()
  await page.waitForURL(ui + home)
  return { context, page, frames, mapTiles: () => mapTiles, mapErrors }
}

function reply(page, method, suffix, action) {
  return Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().startsWith(api) &&
        new URL(response.url()).pathname.endsWith(suffix) &&
        response.request().method() === method,
    ),
    action(),
  ]).then(async ([response]) => {
    const envelope = await response.json()
    assert.ok(
      response.ok() && envelope.success,
      method +
        ' ' +
        suffix +
        ' failed with ' +
        response.status() +
        ' ' +
        (envelope.error_code ?? ''),
    )
    return { data: envelope.data, request: response.request().postDataJSON() }
  })
}

async function dashboard(page) {
  await page.getByRole('link', { name: 'Dashboard', exact: true }).click()
  await button(page, 'SOS').waitFor()
}

async function language(page, value) {
  await page.getByRole('link', { name: 'Profile', exact: true }).click()
  await page.getByLabel('Language', { exact: true }).selectOption(value)
  await reply(page, 'PATCH', '/users/me', () =>
    button(page, 'Update profile').click(),
  )
  await page.reload()
  await page.getByLabel('Language', { exact: true }).waitFor()
  assert.equal(
    await page.getByLabel('Language', { exact: true }).inputValue(),
    value,
  )
  await dashboard(page)
}

async function checkMaps() {
  const { page, mapTiles, mapErrors } = await role(
    'victim2',
    '/victim',
    true,
    true,
  )
  await page.locator('.gm-style').first().waitFor()
  for (const mode of ['roadmap', 'satellite', 'hybrid']) {
    await page.getByLabel('Map mode').selectOption(mode)
    assert.equal(await page.getByLabel('Map mode').inputValue(), mode)
    assert.ok(await page.locator('.gm-style').count())
    await delay(900)
  }
  for (
    let attempt = 0;
    attempt < 25 && !mapTiles() && !mapErrors.size;
    attempt++
  )
    await delay(200)
  assert.ok(
    !mapErrors.size,
    'Google Maps provider error: ' + [...mapErrors].join(', '),
  )
  assert.ok(
    mapTiles() > 0,
    'Google Maps did not load any identifiable map tiles',
  )
  await button(page, 'Leaflet').click()
  await page.locator('.leaflet-container').first().waitFor()
  log(
    'Google Maps rendered with roadmap, satellite and hybrid modes, ' +
      mapTiles() +
      ' successful tile requests, and Leaflet fallback',
  )
}

async function checkCutover() {
  const [manual, gps, responder, driver, admin] = await Promise.all([
    role('victim1', '/victim', false),
    role('victim2', '/victim'),
    role('responder1', '/responder'),
    role('driver1', '/ambulance'),
    role('admin1', '/admin'),
  ])
  const v = manual.page,
    g = gps.page,
    r = responder.page,
    d = driver.page,
    a = admin.page
  await reply(r, 'PATCH', '/responders/me/availability', () =>
    button(r, 'Go available').click(),
  )
  await reply(r, 'PATCH', '/responders/me/location', () =>
    button(r, 'Share foreground GPS').click(),
  )
  await reply(d, 'PATCH', '/ambulances/me/availability', () =>
    button(d, 'Go available').click(),
  )
  await reply(d, 'PATCH', '/ambulances/me/location', () =>
    button(d, 'Share foreground GPS').click(),
  )

  for (const [victim, expectedSource] of [
    [v, 'MANUAL'],
    [g, 'GPS'],
  ]) {
    step =
      expectedSource + ' SOS, matching, and reservation with both flags off'
    await button(victim, /Use current GPS/).click()
    if (expectedSource === 'MANUAL') {
      await text(victim, /Permission denied/).waitFor()
      assert.equal(await button(victim, 'SOS').isDisabled(), true)
      await victim.locator('.leaflet-container').click()
      await button(victim, /^Confirm pin/).click()
    } else {
      await text(victim, /GPS confirmed by browser/).waitFor()
    }

    const report = await reply(victim, 'POST', '/incidents', () =>
      button(victim, 'SOS').click(),
    )
    assert.equal(report.request.location_source, expectedSource)
    assert.equal(report.data.location_source, expectedSource)
    assert.ok(Number.isFinite(Date.parse(report.request.recorded_at)))
    assert.equal(
      Date.parse(report.data.recorded_at),
      Date.parse(report.request.recorded_at),
    )
    if (expectedSource === 'GPS') assert.equal(report.request.gps_accuracy, 17)

    await r.reload()
    await text(r, /Within roughly 200 m/).waitFor()
    await r.getByRole('checkbox').check()
    const accepted = await reply(r, 'POST', '/accept', () =>
      button(r, 'Accept').click(),
    )
    assert.equal(accepted.data.incident_id, report.data.id)
    await a.reload()
    await button(a, report.data.incident_code).click()
    const reservation = await reply(a, 'POST', '/ambulances/dispatch', () =>
      button(a, 'Request dispatch').click(),
    )
    assert.equal(reservation.data.incident_id, report.data.id)

    await reply(a, 'POST', '/incidents/' + report.data.id + '/cancel', () =>
      button(a, 'Cancel incident').click(),
    )
    log(step)
  }
}

let step = 'boot'
try {
  if (maps) {
    step = 'Google Maps rendering and modes'
    await checkMaps()
  } else if (scenario === 'cutover') {
    step = 'cutover setup with both flags off'
    await checkCutover()
  } else {
    step = 'five local accounts and role guards'
    const [victim, responder, driver, hospital, admin] = await Promise.all([
      role('victim1', '/victim', false),
      role('responder1', '/responder'),
      role('driver1', '/ambulance'),
      role('hospital1', '/hospital'),
      role('admin1', '/admin'),
    ])
    const v = victim.page,
      r = responder.page,
      d = driver.page,
      h = hospital.page,
      a = admin.page
    await v.goto(ui + '/admin')
    await v.waitForURL(ui + '/victim')
    await v.getByRole('heading', { name: 'Emergency dashboard' }).waitFor()
    await r.goto(ui + '/responder')
    log(step)

    step = 'device ownership and session restoration'
    await v.getByRole('link', { name: 'Profile', exact: true }).click()
    await v.getByLabel('Device name').fill('Synthetic browser device')
    await reply(v, 'POST', '/devices', () =>
      button(v, 'Register device').click(),
    )
    await text(v, /Synthetic browser device/).waitFor()
    await v.reload()
    await text(v, /Synthetic browser device/).waitFor()
    await r.getByRole('link', { name: 'Profile', exact: true }).click()
    const devices = r.waitForResponse(
      (response) =>
        response.url().startsWith(api) &&
        new URL(response.url()).pathname.endsWith('/devices'),
    )
    await r.reload()
    assert.equal((await (await devices).json()).data.total, 0)
    await r.getByRole('link', { name: 'Dashboard', exact: true }).click()
    await dashboard(v)
    log(step)

    step = 'responder and ambulance foreground GPS'
    await reply(r, 'PATCH', '/responders/me/availability', () =>
      button(r, 'Go available').click(),
    )
    await reply(r, 'PATCH', '/responders/me/location', () =>
      button(r, 'Share foreground GPS').click(),
    )
    await reply(d, 'PATCH', '/ambulances/me/availability', () =>
      button(d, 'Go available').click(),
    )
    await text(d, /Missing or stale GPS/).waitFor()
    await reply(d, 'PATCH', '/ambulances/me/location', () =>
      button(d, 'Share foreground GPS').click(),
    )
    log(step)

    step = 'GPS denial and immediate manual SOS without coordinates'
    await button(v, /Use current GPS/).click()
    await text(v, /Permission denied/).waitFor()
    const sos = await reply(v, 'POST', '/incidents', () =>
      button(v, 'SOS').click(),
    )
    assert.equal(sos.request.location_source, 'UNAVAILABLE')
    assert.ok(!('latitude' in sos.request))
    assert.equal(sos.data.latitude, null)
    const id = sos.data.id
    await v.waitForURL(ui + '/victim/incident/' + id)
    await text(v, 'Incident location unavailable.').waitFor()
    await text(v, /awaiting confirmed coordinates/).waitFor()
    await text(v, 'Simulated · no message sent').first().waitFor()
    await text(v, /FALLBACK · UNKNOWN/).waitFor()
    const summary = v.locator('.ai').locator('p').first()
    const translations = []
    for (const lang of ['en', 'ta', 'hi']) {
      await v.getByLabel('Summary language').selectOption(lang)
      translations.push(await summary.textContent())
    }
    assert.equal(new Set(translations).size, 3)
    log(step + ' and persisted multilingual fallback')

    step = 'manual recovery and automatic responder invitation'
    await v.locator('.leaflet-container').click()
    const recovered = await reply(
      v,
      'PATCH',
      '/incidents/' + id + '/location',
      () => button(v, /Confirm scene pin/).click(),
    )
    assert.equal(recovered.request.location_source, 'MANUAL')
    assert.ok(Number.isFinite(Date.parse(recovered.request.recorded_at)))
    assert.ok(!('accuracy' in recovered.request))
    await text(v, /Pin confirmed/).waitFor()
    await r.reload()
    await text(r, /Within roughly 200 m/).waitFor()
    const accept = button(r, 'Accept')
    assert.equal(await accept.isDisabled(), true)
    await r.getByRole('checkbox').check()
    const accepted = await reply(r, 'POST', '/accept', () => accept.click())
    assert.equal(accepted.data.incident_id, id)
    assert.ok(accepted.data.exact_location)
    log(step)

    step = 'administrator reservation and driver acceptance'
    await a.reload()
    await button(a, sos.data.incident_code).click()
    const reserved = await reply(a, 'POST', '/ambulances/dispatch', () =>
      button(a, 'Request dispatch').click(),
    )
    assert.equal(reserved.data.incident_id, id)
    const dispatch = reserved.data.id
    await d.reload()
    const status = (name) =>
      reply(d, 'PATCH', '/dispatches/' + dispatch + '/status', () =>
        button(d, name).click(),
      )
    await status('ACCEPTED')
    // Foreground geolocation restarts after a full page reload.
    await reply(d, 'PATCH', '/ambulances/me/location', () =>
      button(d, 'Share foreground GPS').click(),
    )
    await status('EN ROUTE')
    await status('ON SCENE')
    await status('PATIENT PICKED UP')
    log(step + ' and live tracking lifecycle')

    step = 'refresh stale hospital availability'
    await reply(h, 'PATCH', '/hospitals/me/availability', () =>
      button(h, 'Save availability').click(),
    )
    await a.reload()
    await button(a, sos.data.incident_code).click()
    step = 'hospital prealert'
    const prealert = await reply(a, 'POST', '/hospitals/prealert', () =>
      button(a, 'Prealert Fictional Demo Hospital 1').click(),
    )
    step = 'hospital acceptance'
    await h.reload()
    await reply(h, 'PATCH', '/' + prealert.data.id + '/status', () =>
      button(h, 'Accept').click(),
    )
    step = 'hospital handover and resolution'
    await status('TRANSPORTING')
    await reply(h, 'PATCH', '/' + prealert.data.id + '/status', () =>
      button(h, 'Confirm patient arrival').click(),
    )
    await status('COMPLETED')
    await reply(a, 'POST', '/incidents/' + id + '/resolve', () =>
      button(a, 'Resolve incident').click(),
    )
    assert.ok(
      victim.frames.some(
        (x) => x.event === 'AUTHENTICATED' && x.incident_id === id,
      ),
    )
    await text(v, /RESOLVED/)
      .first()
      .waitFor()
    assert.ok(
      victim.frames.some(
        (x) => x.event === 'INCIDENT_RESOLVED' && x.incident_id === id,
      ),
    )
    assert.ok(
      driver.frames.some(
        (x) => x.event === 'AMBULANCE_STATUS_UPDATED' && x.incident_id === id,
      ),
    )
    log(step + ' and WebSocket refresh')

    step = 'analytics update'
    await a.getByRole('link', { name: 'Analytics', exact: true }).click()
    await a.waitForURL(ui + '/analytics')
    await a.getByRole('heading', { name: 'Filter reports' }).waitFor()
    await a.getByLabel('dataset', { exact: true }).selectOption('LIVE_DEMO')
    const [analyticsResponse] = await Promise.all([
      a.waitForResponse((response) => {
        const url = new URL(response.url())
        return (
          url.origin === api &&
          url.pathname.endsWith('/analytics/summary') &&
          url.searchParams.get('dataset') === 'LIVE_DEMO'
        )
      }),
      button(a, 'Apply filters').click(),
    ])
    assert.ok(analyticsResponse.ok())
    const counts = await analyticsResponse.json()
    assert.equal(counts.data.total, 1)
    assert.equal(counts.data.resolved, 1)
    log(step)

    step = 'three countdown languages, cancel and 15-second expiry'
    const gpsVictim = await role('victim2', '/victim')
    const g = gpsVictim.page
    const cues = {
      en: 'Are you okay',
      ta: 'நலமாக இருக்கிறீர்களா',
      hi: 'क्या आप ठीक हैं',
    }
    for (const lang of Object.keys(cues)) {
      await language(g, lang)
      await button(g, /Simulate crash/).click()
      await g.getByRole('heading', { name: new RegExp(cues[lang]) }).waitFor()
      await g.waitForFunction(
        (expected) => window.phase6eSpoken.at(-1)?.lang === expected,
        lang + '-IN',
      )
      if (lang !== 'hi') await g.locator('.panel .item button').first().click()
    }
    const start = Date.now()
    g.setDefaultTimeout(25000)
    const simulated = await reply(g, 'POST', '/incidents', () => {})
    assert.ok(Date.now() - start >= 14000)
    assert.equal(simulated.data.source, 'SIMULATED_CRASH')
    assert.equal(simulated.data.status, 'POSSIBLE_CRASH')
    await text(g, /· ACTIVE/)
      .first()
      .waitFor()
    log(step)

    step = 'GPS acquisition, recovery and map modes'
    const fix = await reply(g, 'PATCH', '/location', () =>
      button(g, 'Update incident using GPS').click(),
    )
    assert.equal(fix.request.location_source, 'GPS')
    assert.equal(fix.request.accuracy, 17)
    const captured = await g.evaluate(() => window.phase6eLastCapture)
    assert.equal(fix.request.recorded_at, new Date(captured).toISOString())
    assert.ok(Date.now() - captured < 60000)
    await text(g, /device estimate ±17 m/).waitFor()
    await dashboard(g)
    await button(g, /Use current GPS/).click()
    await text(g, /GPS confirmed by browser/).waitFor()
    await g.locator('.leaflet-container').first().waitFor()
    await g.evaluate(() => {
      navigator.geolocation.getCurrentPosition = (ok) =>
        ok({
          timestamp: Date.now() - 120000,
          coords: { latitude: 13.04, longitude: 80.2, accuracy: 17 },
        })
    })
    await button(g, /Use current GPS/).click()
    await text(g, /Stale or invalid position/).waitFor()
    log(step + ' with stale GPS warning and Leaflet rendering')

    step = 'logout clears device and session state'
    await button(v, 'Sign out').click()
    await v.getByPlaceholder('Your email address').waitFor()
    assert.equal(
      await v.evaluate(() =>
        Object.keys(sessionStorage).some((key) =>
          key.startsWith('crashlink.auth.v3'),
        ),
      ),
      false,
    )
    log(step)
  }
} catch (error) {
  // Never print a browser URL or request headers that might contain a browser Maps key.
  const safeMessage = String(error.message).replace(
    /https?:\/\/[^\s'"]+/g,
    '[url]',
  )
  process.stderr.write(step + ': ' + safeMessage + '\n')
  process.exitCode = 1
} finally {
  await browser.close()
}
