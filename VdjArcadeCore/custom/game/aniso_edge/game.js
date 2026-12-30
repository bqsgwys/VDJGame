import { mount } from '../aniso_match/drive.js'
import { create } from './engine.js'

await mount({
  title: '夜港突围',
  code: 'AQUA EDGE',
  width: 1280,
  height: 720,
  help: '左右移动，双跳追击。按住轻斩连击，按住下再重斩可挑飞。',
  keys: [
    ['KeyA', '←'],
    ['KeyD', '→'],
    ['KeyS', '↓'],
    ['Space', '跳跃'],
    ['KeyL', '闪避'],
    ['KeyU', '拔刀'],
    ['KeyI', '大招'],
    ['KeyK', '重斩'],
    ['KeyJ', '轻斩'],
  ],
  create,
})
