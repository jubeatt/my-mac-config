import { View, div, image, svg } from "gpui-kit"
import {
  v_flex,
  h_flex,
  Slider,
  SliderIndicator,
  SliderState,
  SliderThumb,
  SliderTrack,
} from "gpui-base"
import {
  appHome,
  checking,
  closeOverlay,
  exec,
  pickFiles,
  props as blockProps,
  readTextFile,
  run,
  settings,
  shared,
  theme,
  writeTextFile,
} from "herdr"
import {
  DEFAULT_RECIPE,
  DIM_COLOR,
  IMAGE,
  cropBox,
  deleteImage,
  displayName,
  imageSize,
  importSource,
  listImages,
  nextVersionPath,
  readRecipes,
  removeFile,
  renderImage,
  saveRecipe,
  windowAspect,
} from "./library.js"

const PADDING = 16
const GAP = 12
const TILE_WIDTH = 160 + 2 * 4 + 2 * 2
const PREVIEW_MAX_HEIGHT = 360
const NUDGE = 0.02
const SLIDER_FAST = 10
// Must match TAB_HEIGHT in the shipped sheet-tabs mod so the button lines up with Files and Changes.
const TAB_ROW_HEIGHT = 35

const clamp01 = (value) => Math.min(1, Math.max(0, value))
const alphaHex = (fraction) =>
  Math.round(clamp01(fraction) * 255)
    .toString(16)
    .padStart(2, "0")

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

function textButton(
  id,
  label,
  onClick,
  { tone = "plain", disabled = false } = {},
) {
  const t = theme()
  const colors = {
    plain: [t.raised, t.foreground],
    primary: [t.solid, t.solid_foreground],
    danger: [t.ansi1, t.background],
  }
  const [background, foreground] = colors[tone]
  return h_flex()
    .id(id)
    .role("button")
    .h(28)
    .px(12)
    .items_center()
    .rounded(6)
    .text_size(12.5)
    .bg(background)
    .text_color(foreground)
    .opacity(disabled ? 0.5 : 1)
    .when(!disabled, (el) =>
      el.hover((s) => s.opacity(0.85)).on_click((_e, cx) => onClick(cx)),
    )
    .child(label)
}

function sliderRow(label, value, state, focus) {
  const t = theme()
  return h_flex()
    .track_focus(focus)
    .on_mouse_down("left", (_e, cx) => {
      focus.focus()
      cx.notify()
    })
    .gap(10)
    .items_center()
    .child(
      div()
        .w(64)
        .text_size(12)
        .text_color(focus.is_focused() ? t.accent : t.muted)
        .child(label),
    )
    .child(
      div()
        .flex_1()
        .child(
          Slider.new(state).child(
            SliderTrack.new(state)
              .flex()
              .items_center()
              .h(20)
              .w_full()
              .child(
                SliderIndicator.new(state)
                  .relative()
                  .w_full()
                  .h(4)
                  .rounded(2)
                  .bg(t.border)
                  .range_style((fill) => fill.rounded(2).bg(t.accent))
                  .child(
                    SliderThumb.new(state)
                      .size(14)
                      .rounded(7)
                      .bg(t.foreground)
                      .ml(-7),
                  ),
              ),
          ),
        ),
    )
    .child(div().w(44).text_size(12).text_color(t.foreground).child(value))
}

export default class Wallpaper extends View {
  init(props, cx) {
    this.isButton = Boolean((props ?? blockProps())?.button)
    if (this.isButton) return
    this.images = []
    this.recipes = {}
    this.aspect = 16 / 10
    this.current = null
    this.applied = null
    this.applying = false
    this.busy = false
    this.error = null
    this.columns = 3
    this.editor = null
    this.drag = null
    this.pendingDelete = null
    this.dim = SliderState.new({ min: 0, max: 95, value: DEFAULT_RECIPE.dim })
    this.zoom = SliderState.new({
      min: 100,
      max: 300,
      value: DEFAULT_RECIPE.zoom * 100,
    })
    this.handle = cx.focus_handle()
    this.dimFocus = cx.focus_handle()
    this.zoomFocus = cx.focus_handle()
    this.focusOrder = [this.handle, this.dimFocus, this.zoomFocus]
    this.dim.on("change", (_v, cx) => this.focusOn(this.dimFocus, cx))
    this.zoom.on("change", (_v, cx) => this.focusOn(this.zoomFocus, cx))
    this.handle.focus()
    cx.spawn(async (cx) => {
      try {
        this.images = await listImages()
        this.recipes = await readRecipes()
        this.aspect = await windowAspect()
        const text = await readTextFile(layoutLink())
        this.current = text
          ? (JSON.parse(text).background?.image ?? null)
          : null
        this.applied = this.current
      } catch (e) {
        this.error = String(e)
      }
      cx.notify()
    })
  }

  close() {
    closeOverlay(blockProps().overlay)
  }

  select(path, cx) {
    this.current = path
    this.pendingDelete = null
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

  task(cx, work) {
    if (this.busy) return
    this.busy = true
    this.error = null
    cx.notify()
    cx.spawn(async (cx) => {
      try {
        await work(cx)
      } catch (e) {
        this.error = String(e)
      }
      this.busy = false
      cx.notify()
    })
  }

  openEditor(entry, recipe, cx) {
    this.dim.set_value(recipe.dim)
    this.zoom.set_value(recipe.zoom * 100)
    this.editor = { ...entry, x: recipe.x, y: recipe.y }
    this.focusOn(this.handle, cx)
  }

  edit(path, cx) {
    const recipe = this.recipes[path]
    if (!recipe) return
    this.task(cx, async (cx) => {
      const size = await imageSize(recipe.source)
      this.openEditor(
        { image: path, source: recipe.source, size, fresh: false },
        recipe,
        cx,
      )
    })
  }

  add(paths, cx) {
    const path = paths?.find((p) => IMAGE.test(p))
    if (!path) {
      if (paths?.length)
        this.error = "Only .jpg, .png and .webp images can be added."
      cx.notify()
      return
    }
    this.task(cx, async (cx) => {
      const entry = await importSource(path)
      const size = await imageSize(entry.source)
      this.openEditor({ ...entry, size, fresh: true }, DEFAULT_RECIPE, cx)
    })
  }

  pick(cx) {
    cx.spawn(async (cx) => {
      try {
        const paths = await pickFiles({ prompt: "Add" })
        if (paths) this.add(paths, cx)
      } catch (e) {
        this.error = String(e)
        cx.notify()
      }
    })
  }

  recipe() {
    return {
      dim: Number(this.dim.value()),
      zoom: Number(this.zoom.value()) / 100,
      x: this.editor.x,
      y: this.editor.y,
    }
  }

  cancelEdit(cx) {
    const editor = this.editor
    this.editor = null
    this.drag = null
    this.focusOn(this.handle, cx)
    if (editor.fresh) cx.spawn(async () => removeFile(editor.source))
  }

  saveEdit(cx) {
    const editor = this.editor
    const recipe = this.recipe()
    this.task(cx, async (cx) => {
      const image = editor.fresh
        ? editor.image
        : await nextVersionPath(editor.image)
      const replacing = editor.fresh ? null : editor.image
      await renderImage({ ...editor, image }, this.aspect, recipe)
      this.recipes = await saveRecipe(
        image,
        { source: editor.source, ...recipe },
        replacing,
      )
      if (replacing) await removeFile(replacing)
      this.images = await listImages()
      this.editor = null
      this.drag = null
      this.handle.focus()
      if (!replacing || this.current === replacing) this.select(image, cx)
    })
  }

  requestDelete(cx) {
    const path = this.current
    if (!path || this.images.length < 2) return
    if (this.pendingDelete !== path) {
      this.pendingDelete = path
      cx.notify()
      return
    }
    this.task(cx, async (cx) => {
      const at = this.images.indexOf(path)
      this.select(this.images[at + 1] ?? this.images[at - 1], cx)
      this.recipes = await deleteImage(path)
      this.images = await listImages()
    })
  }

  nudge(dx, dy, cx) {
    this.editor.x = clamp01(this.editor.x + dx)
    this.editor.y = clamp01(this.editor.y + dy)
    cx.notify()
  }

  focusOn(handle, cx) {
    handle.focus()
    cx.notify()
  }

  cycleFocus(step, cx) {
    const count = this.focusOrder.length
    const at = Math.max(
      0,
      this.focusOrder.findIndex((h) => h.is_focused()),
    )
    this.focusOn(this.focusOrder[(at + step + count) % count], cx)
  }

  focusedSlider() {
    if (this.dimFocus.is_focused()) return this.dim
    if (this.zoomFocus.is_focused()) return this.zoom
    return null
  }

  adjust(state, direction, cx) {
    const value = Number(state.value()) + direction * state.step_value()
    state.set_value(
      Math.min(state.max_value(), Math.max(state.min_value(), value)),
    )
    cx.notify()
  }

  move(step, cx) {
    if (this.images.length === 0) return
    const at = this.images.indexOf(this.current)
    const next = at === -1 ? 0 : at + step
    if (next < 0 || next >= this.images.length) return
    this.select(this.images[next], cx)
  }

  onKey(e, cx) {
    if (this.editor) this.onEditorKey(e, cx)
    else this.onGalleryKey(e, cx)
  }

  onGalleryKey(e, cx) {
    const steps = { left: -1, right: 1, up: -this.columns, down: this.columns }
    if (e.key in steps) this.move(steps[e.key], cx)
    else if (e.key === "e") this.edit(this.current, cx)
    else if (e.key === "a") this.pick(cx)
    else if (e.key === "backspace" || e.key === "delete") this.requestDelete(cx)
    else if (e.key === "enter" || e.key === "escape") this.close()
    else return
    cx.stop_propagation()
  }

  onEditorKey(e, cx) {
    const slider = this.focusedSlider()
    const steps = {
      left: [-NUDGE, 0],
      right: [NUDGE, 0],
      up: [0, -NUDGE],
      down: [0, NUDGE],
    }
    const directions = { left: -1, right: 1 }
    const scale = e.modifiers.shift ? SLIDER_FAST : 1
    if (e.key === "tab") this.cycleFocus(e.modifiers.shift ? -1 : 1, cx)
    else if (slider && e.key in directions)
      this.adjust(slider, directions[e.key] * scale, cx)
    else if (!slider && e.key in steps) this.nudge(...steps[e.key], cx)
    else if (e.key === "enter") this.saveEdit(cx)
    else if (e.key === "escape") this.cancelEdit(cx)
    else return
    cx.stop_propagation()
  }

  onResize(size, cx) {
    this.width = size.width / (settings().zoom ?? 1) - 2 * PADDING
    this.columns = Math.max(
      1,
      Math.floor((this.width + GAP) / (TILE_WIDTH + GAP)),
    )
    cx.notify()
  }

  previewScale() {
    const { size } = this.editor
    return Math.min(
      (this.width ?? 600) / size.width,
      PREVIEW_MAX_HEIGHT / size.height,
    )
  }

  startDrag(e, cx) {
    this.handle.focus()
    this.drag = { from: e.position, x: this.editor.x, y: this.editor.y }
    cx.stop_propagation()
  }

  onDragMove(e, cx) {
    if (!this.drag || !this.editor) return
    if (e.pressed_button !== "left") {
      this.drag = null
      return
    }
    const { size } = this.editor
    const box = cropBox(size, this.aspect, this.recipe())
    const toSource = (settings().zoom ?? 1) * this.previewScale()
    const slackX = size.width - box.width
    const slackY = size.height - box.height
    const dx = (e.position.x - this.drag.from.x) / toSource
    const dy = (e.position.y - this.drag.from.y) / toSource
    this.editor.x = slackX > 0 ? clamp01(this.drag.x + dx / slackX) : 0.5
    this.editor.y = slackY > 0 ? clamp01(this.drag.y + dy / slackY) : 0.5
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
      .on_drop((e, cx) => {
        if (!this.editor) this.add(e.paths, cx)
      })
      .on_window_mouse_move((e, cx) => this.onDragMove(e, cx))
      .on_window_mouse_up("left", () => {
        this.drag = null
      })
      .size_full()
      .bg(t.surface)
      .p(PADDING)
      .gap(GAP)
      .child(
        this.editor ? this.renderEditorHeader() : this.renderGalleryHeader(),
      )
      .when(this.error !== null, (el) =>
        el.child(div().text_size(12).text_color(t.ansi1).child(this.error)),
      )
      .child(this.editor ? this.renderEditor() : this.renderGallery())
  }

  renderHeader(title, hint, actions) {
    const t = theme()
    return h_flex()
      .justify_between()
      .items_center()
      .child(
        h_flex()
          .gap(10)
          .items_center()
          .child(
            div()
              .text_size(14)
              .font_semibold()
              .text_color(t.foreground)
              .child(title),
          )
          .child(div().text_size(12).text_color(t.muted).child(hint)),
      )
      .child(h_flex().gap(8).children(actions))
  }

  renderGalleryHeader() {
    const editable = Boolean(this.recipes[this.current])
    const confirming = this.pendingDelete === this.current
    return this.renderHeader(
      "Wallpaper",
      "← → ↑ ↓  E edit  A add  ⌫ delete  Enter / Esc",
      [
        textButton(
          "delete",
          confirming ? "Delete for good?" : "Delete",
          (cx) => this.requestDelete(cx),
          {
            tone: confirming ? "danger" : "plain",
            disabled: this.images.length < 2 || this.busy,
          },
        ),
        textButton("edit", "Edit", (cx) => this.edit(this.current, cx), {
          disabled: !editable || this.busy,
        }),
        textButton("add", "Add…", (cx) => this.pick(cx), {
          disabled: this.busy,
        }),
      ],
    )
  }

  renderEditorHeader() {
    return this.renderHeader(
      displayName(this.editor.image),
      this.focusedSlider()
        ? "← → to adjust, ⇧ for ×10 · Tab to switch"
        : "Drag or ← → ↑ ↓ to move · Tab to switch",
      [
        textButton("cancel", "Cancel", (cx) => this.cancelEdit(cx), {
          disabled: this.busy,
        }),
        textButton(
          "save",
          this.busy ? "Saving…" : "Save",
          (cx) => this.saveEdit(cx),
          {
            tone: "primary",
            disabled: this.busy,
          },
        ),
      ],
    )
  }

  renderGallery() {
    const t = theme()
    return h_flex()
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
            .on_click((e, cx) => {
              if (e.click_count === 2) this.edit(path, cx)
              else this.select(path, cx)
            })
            .child(image(path).w(160).h(90).rounded(4))
            .child(
              div()
                .text_size(12)
                .text_color(active ? t.foreground : t.muted)
                .truncate()
                .child(displayName(path)),
            )
        }),
      )
  }

  renderEditor() {
    const t = theme()
    const { size, source } = this.editor
    const recipe = this.recipe()
    const scale = this.previewScale()
    const box = cropBox(size, this.aspect, recipe)
    const frame = {
      left: box.left * scale,
      top: box.top * scale,
      width: box.width * scale,
      height: box.height * scale,
    }
    const width = size.width * scale
    const height = size.height * scale
    const outside = "#000000b8"
    const shade = (left, top, w, h) =>
      div().absolute().left(left).top(top).w(w).h(h).bg(outside)
    return v_flex()
      .flex_1()
      .gap(GAP)
      .child(
        h_flex()
          .justify_center()
          .child(
            div()
              .id("preview")
              .relative()
              .w(width)
              .h(height)
              .cursor_grab()
              .on_mouse_down("left", (e, cx) => this.startDrag(e, cx))
              .child(image(source).w(width).h(height))
              .child(shade(0, 0, width, frame.top))
              .child(
                shade(
                  0,
                  frame.top + frame.height,
                  width,
                  height - frame.top - frame.height,
                ),
              )
              .child(shade(0, frame.top, frame.left, frame.height))
              .child(
                shade(
                  frame.left + frame.width,
                  frame.top,
                  width - frame.left - frame.width,
                  frame.height,
                ),
              )
              .child(
                div()
                  .absolute()
                  .left(frame.left)
                  .top(frame.top)
                  .w(frame.width)
                  .h(frame.height)
                  .border(2)
                  .border_color(this.handle.is_focused() ? t.accent : t.muted)
                  .bg(`${DIM_COLOR}${alphaHex(recipe.dim / 100)}`),
              ),
          ),
      )
      .child(sliderRow("Dim", `${recipe.dim}%`, this.dim, this.dimFocus))
      .child(
        sliderRow(
          "Zoom",
          `${Math.round(recipe.zoom * 100)}%`,
          this.zoom,
          this.zoomFocus,
        ),
      )
  }
}
