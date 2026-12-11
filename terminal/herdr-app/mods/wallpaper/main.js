import { View, div, image, svg } from "gpui-kit"
import { v_flex, h_flex } from "gpui-base"
import {
  appHome,
  checking,
  closeOverlay,
  exec,
  props as blockProps,
  readTextFile,
  run,
  settings,
  shared,
  theme,
  writeTextFile,
} from "herdr"

const FOLDER = "backgrounds"
const IMAGE = /\.(jpe?g|png|webp)$/i
const PADDING = 16
const GAP = 12
const TILE_WIDTH = 160 + 2 * 4 + 2 * 2
// Must match TAB_HEIGHT in the shipped sheet-tabs mod so the button lines up with Files and Changes.
const TAB_ROW_HEIGHT = 35

function layoutLink() {
  return `${appHome()}/layouts/${shared("layout")}.json`
}

function withBackground(text, to) {
  const from = JSON.parse(text).background?.image
  const swapped = text.replace(`"image": "${from}"`, `"image": "${to}"`)
  if (JSON.parse(swapped).background?.image === to) return swapped
  const layout = JSON.parse(text)
  layout.background = { ...layout.background, image: to }
  return JSON.stringify(layout, null, 2) + "\n"
}

function renderButton() {
  const t = theme()
  return h_flex()
    .size_full()
    .items_end()
    .justify_end()
    .child(
      h_flex()
        .h(TAB_ROW_HEIGHT)
        .items_center()
        .child(
          h_flex()
            .id("wallpaper-open")
            .role("button")
            .h(28)
            .px(9)
            .gap(6)
            .items_center()
            .rounded(7)
            .text_size(12.5)
            .text_color(t.muted)
            .hover((s) => s.bg(t.hover).text_color(t.foreground))
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_click(() => run("mod.open", { name: "wallpaper" }))
            .child(svg("mods/wallpaper/image.svg").size(14))
            .child("Wallpaper"),
        ),
    )
}

export default class Wallpaper extends View {
  init(props, cx) {
    this.isButton = Boolean((props ?? blockProps())?.button)
    if (this.isButton) return
    this.images = []
    this.current = null
    this.applied = null
    this.applying = false
    this.error = null
    this.columns = 3
    this.handle = cx.focus_handle()
    this.handle.focus()
    cx.spawn(async (cx) => {
      const listing = await exec("ls", [`${appHome()}/${FOLDER}`])
      this.images = listing.stdout
        .split("\n")
        .filter((name) => IMAGE.test(name))
        .map((name) => `${FOLDER}/${name}`)
      const text = await readTextFile(layoutLink())
      this.current = text ? (JSON.parse(text).background?.image ?? null) : null
      this.applied = this.current
      cx.notify()
    })
  }

  close() {
    closeOverlay(blockProps().overlay)
  }

  select(path, cx) {
    this.current = path
    cx.notify()
    if (!this.applying && !checking()) this.apply(cx)
  }

  apply(cx) {
    this.applying = true
    cx.spawn(async (cx) => {
      try {
        const link = layoutLink()
        // writeTextFile replaces by rename, which would turn the symlink into a plain file.
        const target = (await exec("realpath", [link])).stdout.trim()
        while (this.applied !== this.current) {
          const wanted = this.current
          const text = await readTextFile(target)
          await writeTextFile(target, withBackground(text, wanted), text)
          // The app watches only ~/.config/herdr-app; a write through the symlink goes unseen for seconds.
          await exec("touch", ["-h", link])
          this.applied = wanted
        }
        this.error = null
      } catch (e) {
        this.error = String(e)
      }
      this.applying = false
      cx.notify()
    })
  }

  move(step, cx) {
    if (this.images.length === 0) return
    const at = this.images.indexOf(this.current)
    const next = at === -1 ? 0 : at + step
    if (next < 0 || next >= this.images.length) return
    this.select(this.images[next], cx)
  }

  onKey(e, cx) {
    const steps = { left: -1, right: 1, up: -this.columns, down: this.columns }
    if (e.key in steps) this.move(steps[e.key], cx)
    else if (e.key === "enter" || e.key === "escape") this.close()
    else return
    cx.stop_propagation()
  }

  onResize(size, cx) {
    const width = size.width / (settings().zoom ?? 1) - 2 * PADDING
    this.columns = Math.max(1, Math.floor((width + GAP) / (TILE_WIDTH + GAP)))
    cx.notify()
  }

  render() {
    if (this.isButton) return renderButton()
    const t = theme()
    return v_flex()
      .id("root")
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.onKey(e, cx))
      .on_size_change((size, cx) => this.onResize(size, cx))
      .size_full()
      .bg(t.surface)
      .p(PADDING)
      .gap(GAP)
      .child(
        h_flex()
          .justify_between()
          .child(
            div()
              .text_size(14)
              .font_semibold()
              .text_color(t.foreground)
              .child("Wallpaper"),
          )
          .child(
            div()
              .id("close")
              .text_size(12)
              .text_color(t.muted)
              .hover((s) => s.text_color(t.foreground))
              .on_click(() => this.close())
              .child("← → ↑ ↓  Enter / Esc"),
          ),
      )
      .when(this.error !== null, (el) =>
        el.child(div().text_size(12).text_color(t.ansi1).child(this.error)),
      )
      .child(
        h_flex()
          .id("grid")
          .flex_1()
          .flex_wrap()
          .content_start()
          .gap(GAP)
          .overflow_y_scrollbar()
          .children(
            this.images.map((path) => {
              const active = path === this.current
              return v_flex()
                .id(`img-${path}`)
                .gap(6)
                .p(4)
                .rounded(8)
                .border(2)
                .border_color(active ? t.accent : "#00000000")
                .hover((s) => s.bg(t.raised))
                .on_click((_e, cx) => this.select(path, cx))
                .child(image(path).w(160).h(90).rounded(4))
                .child(
                  div()
                    .text_size(12)
                    .text_color(active ? t.foreground : t.muted)
                    .truncate()
                    .child(path.slice(FOLDER.length + 1)),
                )
            }),
          ),
      )
  }
}
