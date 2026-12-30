import { mount } from '../aniso_match/drive.js'
import { create } from './engine.js'

await mount({
  title: '星轨速递',
  code: 'ORBIT EXPRESS',
  width: 1440,
  height: 810,
  help: '音符到圈时按上轨 D 或下轨 J，长尾按住，双轨齐按。T 对拍。',
  keys: [
    ['KeyD', '上轨'],
    ['KeyJ', '下轨'],
    ['KeyT', '对拍'],
    ['Minus', '−'],
    ['Equal', '＋'],
  ],
  create,
})
