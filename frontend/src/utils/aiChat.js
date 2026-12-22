// AI 对话消息状态工具：纯函数，便于单测。
let seq = 0

export function makeEntry(role, content = '', status = 'done') {
  seq += 1
  return {
    id: `msg_${Date.now().toString(36)}_${seq}`,
    role,
    content,
    status,
    error: '',
  }
}

// 不可变更新：按 id 合并 patch，返回新数组。
export function reduceMessage(messages, id, patch) {
  return messages.map((m) => (m.id === id ? { ...m, ...patch } : m))
}
