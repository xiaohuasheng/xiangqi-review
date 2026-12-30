'use strict'
const $ = (id) => document.getElementById(id),
  main = document.querySelector('main')
const letters = 'RNBAKABNRCCPPPPPrnbakabnrccppppp',
  names = '車馬相仕帥仕相馬車炮炮兵兵兵兵兵車馬象士將士象馬車砲砲卒卒卒卒卒'
const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
const native = (op, data = {}) => window.webkit.messageHandlers.review.postMessage({ op, ...data })
const coords = (m) => [
  m.charCodeAt(0) - 97,
  9 - Number(m[1]),
  m.charCodeAt(2) - 97,
  9 - Number(m[3]),
]
const outcome = (g) =>
  g.result === '1-0'
    ? '红胜'
    : g.result === '0-1'
      ? '黑胜'
      : g.result === '1/2-1/2'
        ? '和棋'
        : '已结束'
let games = [],
  current,
  turned = false,
  ply = 0,
  trial = null,
  seq = 0,
  reportJob = null,
  toast
const cache = new Map()
function notify(message) {
  $('message').textContent = message
  clearTimeout(toast)
  toast = setTimeout(() => ($('message').textContent = ''), 3500)
}
function decode(g) {
  const info = g.moveinfo
  let initial = START
  if (info.binit) {
    const board = Array.from({ length: 10 }, () => Array(9).fill(''))
    info.binit.match(/../g).forEach(([x, y], i) => {
      if (x !== '9') board[y][x] = letters[i]
    })
    initial = validate(toFEN({ board, side: 'w' }))
  }
  const moves = (info.movelist.match(/..../g) || []).map(
    ([x, y, u, v]) => square(+x, +y) + square(+u, +v),
  )
  const positions = [initial],
    labels = [],
    state = game(initial)
  for (const m of moves) {
    labels.push(notation(positions.at(-1), m))
    if (!state.move({ from: m.slice(0, 2), to: m.slice(2) }))
      throw Error('第 ' + labels.length + ' 手无法回放')
    positions.push(toFEN(parseFEN(state.fen())))
  }
  return { ...g, initial, moves, labels, positions }
}
function selectGame(g) {
  const decoded = decode(g)
  reportDetail = null
  current = decoded
  turned = g.me === 'black'
  ply = 0
  trial = null
  seq++
  $('red').textContent = '红　' + g.players.red.name
  $('black').textContent = g.players.black.name + '　黑'
  $('result').textContent = outcome(g)
  $('slider').max = current.moves.length
  main.hidden = false
  $('welcome').hidden = true
  render()
}
function sheet(title, html) {
  $('reportBack').hidden = true
  $('title').textContent = title
  $('items').innerHTML = html
  if (!$('sheet').open) $('sheet').showModal()
}
function showGames() {
  sheet(
    '最近对局 · ' + games.length,
    games
      .map(
        (g, i) =>
          '<button data-game="' +
          i +
          '" class="' +
          (g.id === current?.id ? 'active' : '') +
          '">' +
          esc(g.players.red.name) +
          '  对  ' +
          esc(g.players.black.name) +
          '<small>' +
          esc(g.adddate) +
          '　' +
          outcome(g) +
          '　' +
          g.moveinfo.movelist.length / 4 +
          ' 手</small></button>',
      )
      .join('') + '<button id="about">关于棋局复盘</button>',
  )
}
let appVersion = '',
  hasUpdates = false
async function loadGames(sync = false) {
  const data = await native('games')
  appVersion = data.version || ''
  hasUpdates = data.updates === true
  games = [
    ...new Map(
      data.games
        .filter((g) => g.moveinfo?.movelist && g.players?.red && g.players?.black)
        .map((g) => [g.id, g]),
    ).values(),
  ].sort((a, b) => b.created - a.created)
  if (!games.length) {
    $('welcome').hidden = false
    return
  }
  if (!current || (sync && games[0].id !== current.id)) selectGame(games[0])
  if (sync) showGames()
  if (data.perf && !sync) await perfTest()
  if (data.openReport && !sync) {
    const match = games.find((g) => String(g.id) === data.openReport)
    if (match) {
      selectGame(match)
      showReport()
      const r = saved(current)
      await native('diagnostic', {
        phase: 'readReport',
        total: current.moves.length,
        completed: r.n,
        issues: r.items.length,
        counts: Array.from(document.querySelectorAll('.sideSummary button'), (b) => b.ariaLabel || b.getAttribute('aria-label')),
      })
    }
  }
  if (data.test && !sync) await selfTest()
}
function currentFen() {
  return trial?.fen || current.positions[ply]
}
function render(motion) {
  const fen = currentFen(),
    next = trial?.rows?.[trial.pick],
    m = trial?.moves.at(-1) || current.moves[ply - 1]
  main.classList.toggle('trial', !!trial)
  $('slider').hidden = !!trial
  $('slider').value = ply
  $('step').textContent = trial
    ? (fen.split(' ')[1] === 'w' ? '红方走' : '黑方走') + '　试走 ' + trial.moves.length + ' 手'
    : ply + ' / ' + current.moves.length + ' 手'
  $('advice').textContent = trial ? (reportDetail ? '返回列表' : '返回实战') : '推荐试走'
  $('prev').textContent = trial ? '悔棋' : '上一步'
  $('prev').disabled = trial ? !trial.moves.length : !ply
  $('next').textContent = trial ? '走这步' : '下一步'
  $('next').disabled = trial ? !next || !!trial.origin : ply === current.moves.length
  $('report').textContent = trial ? '重来' : '报告'
  $('report').disabled = !!trial && !trial.moves.length
  draw(
    fen,
    m && coords(m),
    !trial?.origin && next && coords(next.move),
    trial?.origin,
    trial?.targets || [],
    next?.actual,
    motion,
  )
  let html = ''
  if (!trial) {
    const label = (i) => (i ? esc(current.labels[i - 1]) : '开局')
    const jump = (i) =>
      i < 0 || i > current.moves.length
        ? '<span></span>'
        : '<button data-ply="' + i + '">' + label(i) + '</button>'
    html =
      '<div class="strip">' +
      jump(ply - 1) +
      '<strong>' +
      label(ply) +
      '</strong>' +
      jump(ply + 1) +
      '</div><small>' +
      esc(current.adddate) +
      '</small>'
  } else {
    html =
      '<span class="muted">' + (trial.origin ? '点标记落子' : '分析中 · 可直接走棋') + '</span>'
    if (trial.error) html = '<button id="retry">分析失败，点此重试</button>'
    else if (trial.rows) {
      html = trial.rows.length
        ? '<div class="row">' +
          trial.rows
            .map(
              (r, i) =>
                '<button class="move ' +
                (r.actual ? 'actual' : '') +
                '" data-pick="' +
                i +
                '" aria-pressed="' +
                (!trial.origin && trial.pick === i) +
                '"><span>' +
                (r.actual ? '实战' : ['首选', '第二', '第三'][i]) +
                '</span><b>' +
                esc(notation(fen, r.move)) +
                '</b><span>' +
                (r.mate ? (r.score > 0 ? '有杀' : '被杀') : (r.score > 0 ? '+' : '') + r.score) +
                '</span></button>',
            )
            .join('') +
          '</div><small>' +
          (trial.origin ? '点标记落子' : (trial.note ? trial.note + ' · ' : '') + '点棋子试走') +
          '</small>'
        : '<strong>' + (game(fen).in_check() ? '将死' : '困毙') + '</strong>'
    }
  }
  if ($('info').innerHTML !== html) $('info').innerHTML = html
}
async function search(g, history, count, ms, choices = []) {
  const r = await native('search', {
    fen: g.initial,
    moves: history.join(' '),
    count,
    ms,
    choices: choices.join(' '),
  })
  return r.lines.map((v) => ({ ...v, move: v.pv.split(' ')[0] }))
}
function difference(best, actual) {
  if (!best || !actual) return ''
  if (best.move === actual.move) return '实战同首选'
  if (best.mate && best.score > 0 && !(actual.mate && actual.score > 0)) return '漏杀'
  if (!best.mate && actual.mate && actual.score < 0) return '失误'
  if (!best.mate && !actual.mate) {
    const loss = best.score - actual.score
    return loss >= 120 ? '失误' : loss > 0 ? '实战低 ' + loss + ' 分' : ''
  }
  return ''
}
function positionKey(g, hist, actual) {
  return g.id + '|' + hist.join(' ') + '|' + (actual || '')
}
async function evaluate(g, hist, actual, fast, token) {
  const key = positionKey(g, hist, actual)
  if (!fast && cache.has(key)) return cache.get(key)
  let top = await search(g, hist, fast ? 1 : 3, fast ? 130 : 520)
  if (token !== undefined && token !== seq) return
  if (actual && top.length && !top.some((r) => r.move === actual)) {
    const pool = [...top.map((row) => row.move), actual]
    top = await search(g, hist, pool.length, fast ? 180 : 400, pool)
  }
  const played = top.find((r) => r.move === actual)
  if (actual && !played) throw Error('无法核对实战走法')
  const rows = top.slice(0, 3)
  if (played) rows.push({ ...played, actual: true })
  const result = { rows, note: difference(top[0], played) }
  if (!fast) {
    if (cache.size >= 128) cache.delete(cache.keys().next().value)
    cache.set(key, result)
  }
  return result
}
// 引擎串行搜索。快速连走只保留最新的待算局面，悔棋优先读缓存。
let searching = Promise.resolve()
async function refreshTrial(moves = []) {
  const token = ++seq,
    history = current.moves.slice(0, ply).concat(moves)
  const old = trial?.moves || []
  let common = 0
  while (common < moves.length && moves[common] === old[common]) common++
  const positions = trial ? trial.positions.slice(0, common + 1) : [current.positions[ply]]
  for (let i = common; i < moves.length; i++) positions.push(play(positions.at(-1), moves[i]))
  const fen = positions.at(-1)
  const actual = moves.every((m, i) => m === current.moves[ply + i])
    ? current.moves[history.length]
    : null
  const motion =
    common === old.length && moves.length === common + 1
      ? coords(moves[common])
      : common === moves.length && old.length === common + 1
        ? reverseMove(old[common])
        : null
  trial = { moves, positions, fen, pick: 0 }
  const hit = cache.get(positionKey(current, history, actual))
  if (hit) Object.assign(trial, hit)
  render(motion)
  if (hit) return
  try {
    await searching
    if (token !== seq) return
    const task = evaluate(current, history, actual, false, token)
    searching = task.catch(() => {})
    const result = await task
    if (token !== seq) return
    Object.assign(trial, result)
  } catch (e) {
    if (token !== seq) return
    trial.error = true
    notify(e.message || String(e))
  }
  render()
}
function reverseMove(move) {
  return coords(move.slice(2) + move.slice(0, 2))
}
function step(delta) {
  if (!trial) {
    const old = ply
    ply = Math.min(current.moves.length, Math.max(0, ply + delta))
    if (ply !== old)
      render(delta > 0 ? coords(current.moves[old]) : reverseMove(current.moves[ply]))
    return
  }
  if (delta < 0) return refreshTrial(trial.moves.slice(0, -1))
  const m = trial.rows?.[trial.pick]
  if (m && !trial.origin) return refreshTrial([...trial.moves, m.move])
}
$('board').onclick = (e) => {
  if (!trial) return
  const r = $('board').getBoundingClientRect()
  let x = Math.round((((e.clientX - r.left) * 1840) / r.width - 152) / 192),
    y = Math.round((((e.clientY - r.top) * 2040) / r.height - 156) / 192)
  if (turned) {
    x = 8 - x
    y = 9 - y
  }
  if (x < 0 || x > 8 || y < 0 || y > 9) return
  const target = trial.targets?.find((c) => c[2] === x && c[3] === y)
  if (target) return refreshTrial([...trial.moves, square(target[0], target[1]) + square(x, y)])
  const start = square(x, y)
  const targets = legalMoves(trial.fen, start).map((to) => coords(start + to))
  trial.origin = targets.length && String(trial.origin) !== String([x, y]) ? [x, y] : null
  trial.targets = trial.origin ? targets : []
  render()
}
let swipe
$('board').onpointerdown = (e) => {
  if (!trial && e.isPrimary) swipe = [e.clientX, e.clientY]
}
$('board').onpointercancel = () => (swipe = null)
$('board').onpointerup = (e) => {
  if (!swipe || trial || !e.isPrimary) return
  const dx = e.clientX - swipe[0],
    dy = e.clientY - swipe[1]
  swipe = null
  if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1)
}
$('prev').onclick = () => step(-1)
$('next').onclick = () => step(1)
$('slider').oninput = (e) => {
  ply = +e.target.value
  render()
}
$('flip').onclick = () => {
  turned = !turned
  render()
}
$('advice').onclick = () => {
  if (!trial) return refreshTrial()
  seq++
  trial = null
  render()
  if (reportDetail) showReport()
}
$('info').onclick = (e) => {
  const b = e.target.closest('button')
  if (!b) return
  if (b.dataset.ply !== undefined) return step(+b.dataset.ply - ply)
  if (b.id === 'retry') return refreshTrial(trial.moves)
  trial.pick = +b.dataset.pick
  trial.origin = null
  trial.targets = []
  render()
}
$('list').onclick = showGames
$('sync').onclick = $('start').onclick = () => native('sync')
$('close').onclick = () => $('sheet').close()
let activeReport = false
const reportWarnings = new Map()
function storeReport(g, r) {
  try {
    const data = JSON.stringify(r)
    if (window.Android?.saveReport) {
      if (!window.Android.saveReport(String(g.id), data)) throw Error('写入失败')
    } else localStorage.setItem('report.' + g.id, data)
    reportWarnings.delete(g.id)
  } catch {
    reportWarnings.set(g.id, '无法保存进度，请检查设备空间后重试')
    throw Error('无法保存进度')
  }
}
function reportMessage(g, r, busy) {
  if (reportWarnings.has(g.id)) return reportWarnings.get(g.id)
  if (busy) return reportJob.retry ? '第 ' + (r.n + 1) + ' 手重试中' : ''
  if (r.error) return r.error
  if (r.n === g.moves.length) return ''
  if (r.state === 'paused') return '已暂停'
  if (r.state === 'running') return '上次分析中断，可从第 ' + (r.n + 1) + ' 手继续'
  return ''
}
function saved(g) {
  try {
    return (
      JSON.parse(
        window.Android?.readReport?.(String(g.id)) ?? localStorage.getItem('report.' + g.id),
      ) || { n: 0, items: [] }
    )
  } catch {
    return { n: 0, items: [] }
  }
}
const reportSide = (g, x) => (g.positions[x.i].split(' ')[1] === 'w' ? '红方' : '黑方')
function sideSummary(g, r) {
  const cell = (side, kind) => {
    const n = r.items.filter((x) => x.note === kind && reportSide(g, x) === side).length
    const text = r.n ? n + '个' : '—'
    return `<button data-side="${side}" data-kind="${kind}" aria-label="${side}${kind} ${text}"
      ${n ? '' : 'disabled'}>${text}</button>`
  }
  const player = (side, name) =>
    `<strong>${side}<span>${esc(name)}</span></strong>`
  return `<div class="sideSummary">
    ${player('红方', g.players.red.name)}<b>${outcome(g)}</b>${player('黑方', g.players.black.name)}
    ${cell('红方', '漏杀')}<span>漏杀</span>${cell('黑方', '漏杀')}
    ${cell('红方', '失误')}<span>失误摘要</span>${cell('黑方', '失误')}
  </div>`
}
let reportDetail = null
function showReport() {
  activeReport = true
  const g = current,
    r = saved(g),
    busy = reportJob?.id === g.id,
    done = r.n === g.moves.length,
    message = reportMessage(g, r, busy)
  if (reportDetail) {
    const { side, kind } = reportDetail
    const rows = r.items.filter((x) => x.note === kind && reportSide(g, x) === side)
    const scroll = $('sheet').open ? $('sheet').scrollTop : reportDetail.scroll
    sheet(
      side + kind + ' · ' + rows.length + ' 处',
      '<div class="reviewLine caption"><span>手数</span><span>实战</span><span></span><span>建议</span></div>' +
        rows
          .map((x) => {
            const red = reportSide(g, x) === '红方'
            return (
              '<button class="reviewLine" data-review="' +
              x.i +
              '"><span class="' +
              (red ? 'red' : '') +
              '">' +
              (red ? '红' : '黑') +
              ' ' +
              (x.i + 1) +
              '</span><span>' +
              esc(g.labels[x.i]) +
              '</span><span>→</span><b>' +
              esc(x.label) +
              '</b><span>›</span></button>'
            )
          })
          .join(''),
    )
    $('reportBack').hidden = false
    $('sheet').scrollTop = scroll
    return
  }
  const summary = sideSummary(g, r)
  sheet(
    '复盘报告',
    summary +
      '<div class="reportProgress"><span>' +
      (done ? '已完成' : '已分析') +
      ' ' +
      r.n +
      ' / ' +
      g.moves.length +
      ' 手</span>' +
      '<button id="analyze" class="' +
      (busy || done ? '' : 'primary') +
      '">' +
      (busy ? '暂停分析' : done ? '重新分析' : r.n ? '继续分析' : '分析本局') +
      '</button></div>' +
      (message ? '<small class="red" role="status">' + esc(message) + '</small>' : ''),
  )
}
function backToCounts() {
  reportDetail = null
  showReport()
  $('sheet').scrollTop = 0
}
$('reportBack').onclick = backToCounts
$('sheet').oncancel = (e) => {
  if (activeReport && reportDetail) {
    e.preventDefault()
    backToCounts()
  }
}
// 同一手重试时保留原进度。只有初筛和必要的复核都完成，才提交这一手。
async function analyzeMove(g, i, job) {
  const history = g.moves.slice(0, i)
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      let result = await evaluate(g, history, g.moves[i], attempt === 0)
      if (job !== reportJob) return
      if (attempt === 0 && ['漏杀', '失误'].includes(result.note))
        result = await evaluate(g, history, g.moves[i], false)
      return result
    } catch (error) {
      if (job !== reportJob) return
      if (attempt === 2) throw error
      job.retry = true
      if (activeReport && g === current) showReport()
      await new Promise((resolve) => setTimeout(resolve, 200 * (attempt + 1)))
      if (job !== reportJob) return
    }
  }
}
function pauseAnalysis() {
  if (!reportJob) return
  const g = reportJob.game
  reportJob = null
  const r = saved(g)
  if (r.n < g.moves.length) {
    r.state = 'paused'
    try {
      storeReport(g, r)
    } catch {
      /* 提示保留在报告中 */
    }
  }
}
async function analyze() {
  if (reportJob?.id === current.id) {
    pauseAnalysis()
    showReport()
    return
  }
  pauseAnalysis()
  const g = current,
    job = { id: g.id, game: g }
  reportJob = job
  let r = saved(g)
  if (r.n === g.moves.length) r = { n: 0, items: [] }
  r.state = 'running'
  delete r.error
  try {
    storeReport(g, r)
    if (activeReport) showReport()
    while (r.n < g.moves.length && job === reportJob) {
      const i = r.n
      const result = await analyzeMove(g, i, job)
      if (job !== reportJob) return
      job.retry = false
      if (['漏杀', '失误'].includes(result.note))
        r.items.push({
          i,
          note: result.note,
          label: notation(g.positions[i], result.rows[0].move),
          result,
        })
      r.n++
      if (r.n === g.moves.length) r.state = 'complete'
      storeReport(g, r)
      if (activeReport && g === current) showReport()
    }
  } catch (e) {
    if (job !== reportJob || reportWarnings.has(g.id)) return
    r.state = 'error'
    r.error = '第 ' + (r.n + 1) + ' 手未完成 · ' + String(e?.message || e).slice(0, 100)
    try {
      storeReport(g, r)
    } catch {
      /* 保存失败时显示设备空间提示 */
    }
  } finally {
    if (job === reportJob) {
      reportJob = null
      if (activeReport && g === current) showReport()
    }
  }
}
$('report').onclick = () => {
  if (trial) return refreshTrial()
  reportDetail = null
  showReport()
}
$('sheet').onclose = () => {
  activeReport = false
  if (!trial) reportDetail = null
}
$('items').onclick = (e) => {
  const b = e.target.closest('button')
  if (!b) return
  if (b.dataset.kind) {
    reportDetail = { kind: b.dataset.kind, side: b.dataset.side, scroll: 0 }
    showReport()
    $('sheet').scrollTop = 0
    return
  }
  if (b.dataset.review && reportDetail) reportDetail.scroll = $('sheet').scrollTop
  if (b.id === 'analyze') return analyze()
  if (b.id === 'updates') return native('updates')
  if (b.id === 'about')
    return sheet(
      '棋局复盘' + (appVersion ? ' ' + appVersion : ''),
      (hasUpdates ? '<button id="updates" class="primary">检查更新</button>' : '') +
        '<p>本地分析 · Pikafish</p><p>仅供个人非商业赛后学习。引擎采用 GPLv3，规则来自 xiangqi.js。对局和报告保存在本机。</p>',
    )
  $('sheet').close()
  activeReport = false
  if (b.dataset.game) {
    if (reportJob && reportJob.id !== games[+b.dataset.game].id) pauseAnalysis()
    selectGame(games[+b.dataset.game])
  }
  if (b.dataset.review) {
    ply = +b.dataset.review
    const row = saved(current).items.find((x) => x.i === ply)
    if (row?.result)
      cache.set(positionKey(current, current.moves.slice(0, ply), current.moves[ply]), row.result)
    refreshTrial()
  }
}
async function selfTest() {
  const summary = { count: games.length, steps: 0 }
  try {
    for (const g of games) summary.steps += decode(g).moves.length
    const g = current
    const i = Math.min(40, g.moves.length - 1)
    ply = i
    await refreshTrial()
    const result = trial.rows
    summary.top = result.filter((r) => !r.actual).map((r) => notation(trial.fen, r.move))
    summary.actual = notation(trial.fen, result.at(-1).move)
    summary.note = trial.note
    await step(1)
    summary.reply = trial.rows.length
    await step(-1)
    summary.undo = trial.fen === g.positions[i]
    const other = game(trial.fen)
      .moves({ verbose: true })
      .find((m) => m.from + m.to !== g.moves[i])
    if (other) {
      await refreshTrial([other.from + other.to])
      summary.free = trial.rows.length
    }
    trial = null
    ply = 0
    render()
    await native('diagnostic', { ...summary, phase: '整盘分析' })
    await analyze()
    const full = saved(g)
    summary.analyzed = full.n
    summary.mistakes = full.items.filter((x) => x.note === '失误').length
    summary.misses = full.items.filter((x) => x.note === '漏杀').length
    summary.ok = full.n === g.moves.length && summary.undo && summary.top.length > 0
  } catch (e) {
    summary.error = String(e)
  } finally {
    trial = null
    ply = 0
    render()
    await native('diagnostic', summary)
  }
}
window.addEventListener('unhandledrejection', (e) => notify(e.reason.message || String(e.reason)))
surface()
loadGames().catch((e) => {
  notify(String(e))
  native('diagnostic', { error: String(e) }).catch(() => {})
})
async function perfTest() {
  const g = games.find((g) => g.moveinfo.movelist.length >= 12)
  if (!g) return native('diagnostic', { error: '需要至少三手的对局' })
  if (current.id !== g.id) selectGame(g)
  const frame = () => new Promise(requestAnimationFrame)
  let direction = 1
  const cpu = [],
    gaps = []
  for (let i = 0; i < 32; i++) {
    const start = performance.now()
    if (ply === current.moves.length || !ply) direction = ply ? -1 : 1
    step(direction)
    cpu.push(performance.now() - start)
    await frame()
    gaps.push(performance.now() - start)
  }
  const stats = (a) =>
    a
      .slice(2)
      .sort((a, b) => a - b)
      .filter((_, i) => [15, 28, 29].includes(i))
  ply = 0
  await refreshTrial()
  const pending = refreshTrial([current.moves[0]])
  // 留出时间让首个搜索在真机引擎里执行，再模拟下一手选子、落子。
  await new Promise((resolve) => setTimeout(resolve, 100))
  const busy = !trial.rows
  const start = performance.now()
  const r = $('board').getBoundingClientRect()
  const click = (x, y) =>
    $('board').onclick({
      clientX: r.left + ((152 + 192 * (turned ? 8 - x : x)) * r.width) / 1840,
      clientY: r.top + ((156 + 192 * (turned ? 9 - y : y)) * r.height) / 2040,
    })
  const [x, y, u, v] = coords(current.moves[1])
  click(x, y)
  const selected = !!trial.origin
  const reply = click(u, v)
  const played = trial.fen === current.positions[2]
  const input = performance.now() - start
  const ready = !!trial.rows
  await Promise.all([pending, reply])
  const elapsed = performance.now() - start
  const valid =
    trial.rows?.find((r) => r.actual)?.move === current.moves[2] &&
    trial.fen === current.positions[2]
  await step(-1)
  const undo = trial.fen === current.positions[1]
  await native('diagnostic', {
    phase: 'inFlight',
    busy,
    count: games.length,
    cpu: stats(cpu),
    frames: stats(gaps),
    ready,
    elapsed,
    input,
    selected,
    played,
    valid,
    undo,
    plies: current.moves.length,
  })
}
