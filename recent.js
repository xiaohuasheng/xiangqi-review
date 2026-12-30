async (action, id = "") => {
  if (location.origin !== "https://h5login.qqchess.qq.com") return {error:"请回到腾讯天天象棋页面"}
  if (!window.System) return {}
  const cc = window.cc || await System.import("cc")
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
  const nodes = []
  function walk(n) {
    if (!n?.active) return
    nodes.push(n)
    n.children.forEach(walk)
  }
  walk(cc.director.getScene())
  const find = name => nodes.find(n => n.name === name)
  const all = name => nodes.flatMap(n => n.components).filter(x => cc.js.getClassName(x) === name)
  function click(n) {
    const b = n?.getComponent("cc.Button")
    if (!b?.interactable || !n.activeInHierarchy) return false
    b.clickEvents.forEach(e => e.emit([b]))
    n.emit("click", b)
    return true
  }
  const child = n => n?.getChildByName("ElementContent")
  if (action === "enter") {
    if (find("MyQipuListScene")) return {ok:nodes.some(n=>n.name==="Lbl_Title" && n.getComponent("cc.Label")?.string==="最近对局-象棋")}
    if (find("WarmUpActivityPanel")) click(find("WarmUpActivityPanel").getChildByName("btnClose"))
    else if (find("ZoneChoose_qipu_Item")) click(child(find("ZoneChoose_qipu_Item")))
    else if (find("QipuLibraryScene")) return {}
    else if (find("Qipu")) click(child(find("Qipu")))
    else if (find("StartSceneForLandscape")) click(find("LearnTabButton"))
    return {}
  }
  const game = all("QipuGameScene")[0]
  if (action === "read") {
    const w = Object.values(game || {}).find(x=>x?.lDataID && x.sData)
    if (!w) return {}
    if (String(w.lDataID)!==id) return {error:"对局编号不匹配"}
    const d=JSON.parse(w.sData), u=d.userinfo, m=d.moveinfo
    if (!u || typeof m?.movelist!=="string") return {error:"缺少原始棋谱"}
    const me=["red","black"].find(k=>w.stUserID?.uUin && String(u[k+"uin"])===String(w.stUserID.uUin))
    // 账号标识仅在浏览器中用于判断执子方，不保存登录信息、头像和账号编号。
    const players={}
    for (const k of ["red","black"]) {
      players[k]={name:u[k+"name"],score:u[k+"score"],team:u[k+"team"]}
    }
    const {title,adddate,editdate,classinfo,result,resultType,timerule,iGameoverReason,open,ecco,type,intro}=d
    const {binit,movelist,movetag,steptimecosts,firstnum,redmove,curfen}=m
    return {ok:true,data:{id,me:me||"unknown",players,title,adddate,editdate,classinfo,result,resultType,timerule,
      iGameoverReason,open,ecco,type,intro,started:w.iGameBeginTime,created:w.iCreateTime,
      moveinfo:{binit,movelist,movetag,steptimecosts,firstnum,redmove,curfen}}}
  }
  if (action === "close") {
    if (!game) return {ok:!!find("MyQipuListScene")}
    if (click(find("Btn_Back"))) return {ok:true}
    if (typeof game.onKeyBackReleased === "function") {game.onKeyBackReleased();return {ok:true}}
    return {}
  }
  if (!find("MyQipuListScene") || game) return {}
  if (!nodes.some(n=>n.name==="Lbl_Title" && n.getComponent("cc.Label")?.string==="最近对局-象棋")) return {}
  const scroll=all("cc.ScrollView").find(s=>s.node.name==="scrollview")
  const items=all("QipuRecentItem")
  const list=all("MultiListView")[0]
  // 依据已显示行识别数据源，避开随页面版本改变的属性名。
  const sources=Object.values(list||{}).filter(Array.isArray).flat().filter(x=>x?.dataSource)
  const rows=sources.flatMap(x=>Object.values(x.dataSource)).find(v=>Array.isArray(v)&&v.includes(items[0]?._data)&&v[0]?.qipuId)
  if (!rows || !scroll) return {}
  if (action==="list") {
    const ids=rows.map(d=>String(d.qipuId))
    if(rows.some((d,j)=>d.iPos!==j+1 || (typeof d.qipuId==="number"&&!Number.isSafeInteger(d.qipuId))))return {error:"对局序号异常"}
    return {ok:true,ids,total:rows[0].iTotal}
  }
  if (action === "more") {
    scroll.scrollToBottom(.2)
    await wait(500)
    // 列表需要一次真实的上拉手势才会加载下一页。
    const box = document.querySelector("canvas"), rect = box.getBoundingClientRect()
    const pos = scroll.node.worldPosition, size = cc.view.getVisibleSize()
    for (let i=0;i<=14;i++) {
      box.dispatchEvent(new MouseEvent(i===0?"mousedown":i===14?"mouseup":"mousemove",{
        clientX:rect.left+rect.width*pos.x/size.width,
        clientY:rect.top+rect.height*(1-(pos.y-110+i*20)/size.height),
        bubbles:true,buttons:i===14?0:1
      }))
      await wait(25)
    }
    return {ok:true}
  }
  if(action!=="open")return {error:"未知操作"}
  const item=items.find(x=>String(x._data?.qipuId)===id)
  if(item)return {ok:click(item.m_itemBtn.node)}
  const arr=rows,key="qipuId"
  const index = arr.findIndex(d=>String(d[key])===id)
  const first = items[0], next = items[1]
  if (index<0) return {error:"当前列表找不到编号"}
  if (!first) {
    scroll.scrollToBottom(.15)
    return {}
  }
  const delta = next ? first.node.worldPosition.y-next.node.worldPosition.y :
    first.node.getComponent("cc.UITransform").height*first.node.worldScale.y
  const y = first.node.worldPosition.y-(index-arr.indexOf(first._data))*delta
  const target = scroll.getScrollOffset().y+(scroll.node.worldPosition.y-y)/scroll.node.worldScale.y
  scroll.scrollToOffset(new cc.Vec2(0,Math.max(0,Math.min(target,scroll.getMaxScrollOffset().y))),.15)
  return {}
}
