import { mount } from '../aniso_match/drive.js'
import { create } from './engine.js'

await mount({
  title: '潮汐战线',
  code: 'TIDAL FRONT',
  width: 836,
  height: 267,
  help: '方向键移动，按住 J 射击，K 满能量释放，C 切换认知滤网。',
  keys: [
    ['KeyA', '←'],
    ['KeyW', '↑'],
    ['KeyS', '↓'],
    ['KeyD', '→'],
    ['KeyC', '滤网'],
    ['KeyK', '爆发'],
    ['KeyJ', '射击'],
  ],
  create,
})
