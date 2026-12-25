<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import AppIcon from './AppIcon.vue'
// Overflow menu of the top app bar (the App's ⋮). Items are buttons in the default slot;
// choosing one, Escape or a click elsewhere closes it.
defineProps<{ label: string }>()
const root = ref<HTMLDetailsElement>()
const list = ref<HTMLElement>()
const up = ref(false)
const room = ref<string>()
// The list opens towards the side with room for it and scrolls when neither side has enough:
// the app bar, the navigation bar of narrow screens and scrolling panes all cover or cut it.
function place() {
  up.value = false
  room.value = undefined
  if (!root.value?.open || !list.value) return
  let top = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0
  let bottom = window.innerHeight
  const navigation = document.querySelector('.rail')?.getBoundingClientRect()
  if (navigation && navigation.top > 0) bottom = Math.min(bottom, navigation.top)
  for (let box = root.value.parentElement; box; box = box.parentElement) {
    if (getComputedStyle(box).overflowY === 'visible') continue
    const area = box.getBoundingClientRect()
    top = Math.max(top, area.top)
    bottom = Math.min(bottom, area.bottom)
  }
  const button = root.value.getBoundingClientRect()
  const below = bottom - button.bottom - 8
  const above = button.top - top - 8
  const height = list.value.scrollHeight
  if (height <= below) return
  up.value = above > below
  room.value = `${Math.max(up.value ? above : below, 96)}px`
}
function close() {
  if (root.value) root.value.open = false
}
function outside(event: Event) {
  if (root.value?.open && !root.value.contains(event.target as Node)) close()
}
document.addEventListener('click', outside, true)
onBeforeUnmount(() => document.removeEventListener('click', outside, true))
</script>

<template>
  <details ref="root" class="app-menu" @toggle="place" @keydown.escape="close">
    <summary :aria-label="label" :title="label"><AppIcon name="more" /></summary>
    <div
      ref="list"
      class="app-menu-list"
      :class="{ up }"
      :style="{ maxHeight: room }"
      role="menu"
      @click="close"
    >
      <slot />
    </div>
  </details>
</template>

<style scoped>
.app-menu {
  position: relative;
  flex-shrink: 0;
}
.app-menu > summary {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  min-height: 48px;
  border-radius: 50%;
  color: var(--md-sys-color-on-surface-variant);
  list-style: none;
}
.app-menu > summary::before {
  display: none;
}
.app-menu > summary:hover {
  background: color-mix(in srgb, var(--md-sys-color-on-surface) 8%, transparent);
}
.app-menu-list {
  position: absolute;
  right: 4px;
  top: 44px;
  z-index: 10;
  min-width: 200px;
  padding: 8px 0;
  border-radius: 4px;
  background: var(--md-sys-color-surface-container);
  box-shadow: var(--md-sys-elevation-level3);
  box-sizing: border-box;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.app-menu-list.up {
  top: auto;
  bottom: 44px;
}
.app-menu-list :slotted(button) {
  display: block;
  width: 100%;
  height: 48px;
  padding: 0 12px;
  border: 0;
  background: none;
  color: var(--md-sys-color-on-surface);
  font: inherit;
  font-size: 14px;
  text-align: start;
  white-space: nowrap;
}
.app-menu-list :slotted(button:hover) {
  background: color-mix(in srgb, var(--md-sys-color-on-surface) 8%, transparent);
}
.app-menu-list :slotted(button:disabled) {
  opacity: 0.38;
}
.app-menu-list :slotted(button.danger) {
  color: var(--md-sys-color-error);
}
</style>
