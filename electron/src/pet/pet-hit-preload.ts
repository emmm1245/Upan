// 这个文件用于给智能伙伴输入窗口暴露最小的鼠标事件转发接口。
import { contextBridge, ipcRenderer } from 'electron'

type PetHitPointerEventPayload = {
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel' | 'contextmenu'
  button: number
  pointerId: number
  clientX: number
  clientY: number
  screenX: number
  screenY: number
}

contextBridge.exposeInMainWorld('upanPetHit', {
  sendPointerEvent(payload: PetHitPointerEventPayload) {
    ipcRenderer.send('upan:pet-hit-pointer-event', payload)
  },
})
