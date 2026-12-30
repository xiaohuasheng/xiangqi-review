// 本地复盘页独占。腾讯网页在另一个 WebView 中打开。
const callbacks = new Map()
let request = 0
window.webkit = {
  messageHandlers: {
    review: {
      postMessage(message) {
        return new Promise((resolve, reject) => {
          const id = ++request
          callbacks.set(id, { resolve, reject })
          Android.send(id, JSON.stringify(message))
        })
      },
    },
  },
}
window.reviewReply = (id, result) => {
  const task = callbacks.get(id)
  callbacks.delete(id)
  if (!task) return
  if (result.error) task.reject(Error(result.error))
  else task.resolve(result)
}
