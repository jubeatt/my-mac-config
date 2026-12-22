vim.pack.add({ "https://github.com/folke/snacks.nvim" })

require("snacks").setup({
  image = { enabled = true },
})

-- Herdr.app terminals report 0 pixels in TIOCGWINSZ; use the cell size .zshrc queried.
local herdr_cell_width, herdr_cell_height = (vim.env.HERDR_CELL_SIZE or ""):match("^(%d+)x(%d+)$")
if herdr_cell_width then
  local image_terminal = require("snacks.image.terminal")
  local terminal_size = image_terminal.size
  image_terminal.size = function()
    local size = terminal_size()
    if size.cell_width == 0 then
      size.cell_width = math.floor(tonumber(herdr_cell_width) or 0)
      size.cell_height = math.floor(tonumber(herdr_cell_height) or 0)
      size.width = size.columns * size.cell_width
      size.height = size.rows * size.cell_height
      size.scale = math.max(1, size.cell_width / 8)
    end
    return size
  end
end

-- Images stay blank after switching buffers; drop once snacks.nvim PR #2635 is merged.
local image_placement = require("snacks.image.placement")
local placement_update = image_placement.update
image_placement.update = function(self)
  if self.hidden and self:ready() and #self:wins() > 0 then
    self.hidden = false
  end
  return placement_update(self)
end

-- snacks sizes single-row inline images as width / height + 2 cells, which stretches square icons.
local placement_state = image_placement.state
image_placement.state = function(self)
  local state = placement_state(self)
  if self.opts.inline and state.loc.height == 1 then
    local terminal_size = Snacks.image.terminal.size()
    local image_size = Snacks.image.util.dim(self.img.file)
    local cell_ratio = terminal_size.cell_height / terminal_size.cell_width
    state.loc.width = math.max(1, math.floor(image_size.width / image_size.height * cell_ratio + 0.5))
  end
  return state
end

local function cache_svg(data)
  local ok, svg = pcall(vim.base64.decode, data)
  if not ok then
    return
  end
  local root = Snacks.image.config.cache
  local file = ("%s/%s.svg"):format(root, vim.fn.sha256(svg):sub(1, 16))
  if vim.fn.filereadable(file) == 0 then
    vim.fn.mkdir(root, "p")
    local fd = assert(io.open(file, "w"))
    fd:write(svg)
    fd:close()
  end
  return file
end

-- snacks skips svg+xml data URIs, and concealed ones still take wrapped rows, hiding the image
-- once the float clips the line; link a cached file instead.
local open_floating_preview = vim.lsp.util.open_floating_preview
vim.lsp.util.open_floating_preview = function(contents, syntax, opts)
  contents = vim.tbl_map(function(line)
    return (line:gsub("data:image/svg%+xml;base64,([%w+/=]+)", cache_svg))
  end, contents)
  return open_floating_preview(contents, syntax, opts)
end
