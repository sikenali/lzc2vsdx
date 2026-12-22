import test from 'node:test'
import assert from 'node:assert/strict'
import { makeEntry, reduceMessage } from './utils/aiChat.js'

test('makeEntry 生成 user 气泡', () => {
  const e = makeEntry('user', '登录流程', 'done')
  assert.equal(e.role, 'user')
  assert.equal(e.content, '登录流程')
  assert.equal(e.status, 'done')
  assert.ok(e.id)
})

test('reduceMessage 追加流式增量', () => {
  const list = [makeEntry('assistant', '正在', 'streaming')]
  const next = reduceMessage(list, list[0].id, { content: '正在解析' })
  assert.equal(next[0].content, '正在解析')
})

test('reduceMessage 标记 error', () => {
  const list = [makeEntry('assistant', '', 'streaming')]
  const next = reduceMessage(list, list[0].id, { status: 'error', error: 'boom' })
  assert.equal(next[0].status, 'error')
  assert.equal(next[0].error, 'boom')
})

test('reduceMessage 不可变更新', () => {
  const list = [makeEntry('assistant', '', 'streaming')]
  const next = reduceMessage(list, list[0].id, { content: 'x' })
  assert.notEqual(next, list)
  assert.notEqual(next[0], list[0])
  assert.equal(list[0].content, '')
})
