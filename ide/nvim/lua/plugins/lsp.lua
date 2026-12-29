vim.pack.add({
  "https://github.com/neovim/nvim-lspconfig",
  "https://github.com/folke/lazydev.nvim",
  "https://github.com/mason-org/mason.nvim",
  "https://github.com/mason-org/mason-lspconfig.nvim",
  "https://github.com/folke/trouble.nvim",
  "https://github.com/mfussenegger/nvim-jdtls",
  "https://github.com/JavaHello/spring-boot.nvim",
})

vim.diagnostic.config({
  severity_sort = true,
  virtual_text = true,
  jump = {
    on_jump = function(diagnostic, bufnr)
      if diagnostic then
        vim.diagnostic.open_float({ bufnr = bufnr, scope = "cursor", focus = false })
      end
    end,
  },
})

local function is_valid_utf8(text)
  local i, n = 1, #text
  while i <= n do
    local byte = text:byte(i)
    local len = (byte < 0x80 and 1) or (byte >= 0xC2 and byte < 0xE0 and 2) or (byte >= 0xE0 and byte < 0xF0 and 3)
      or (byte >= 0xF0 and byte < 0xF5 and 4)
    if not len or i + len - 1 > n then
      return false
    end
    for j = i + 1, i + len - 1 do
      local continuation = text:byte(j)
      if continuation < 0x80 or continuation > 0xBF then
        return false
      end
    end
    i = i + len
  end
  return true
end

local invalid_utf8_log = vim.fs.joinpath(vim.fn.stdpath("log"), "invalid-utf8.log")

local function report_invalid_utf8(bufnr, lnum, line)
  local entry = string.format(
    "[%s] %s:%d mode=%s line=%s",
    os.date("%Y-%m-%d %H:%M:%S"),
    vim.api.nvim_buf_get_name(bufnr),
    lnum,
    vim.api.nvim_get_mode().mode,
    line:gsub("[\128-\255]", function(byte)
      return string.format("\\x%02X", byte:byte())
    end)
  )
  local file = io.open(invalid_utf8_log, "a")
  if file then
    file:write(entry, "\n")
    file:close()
  end
  vim.notify("Invalid UTF-8 in buffer, logged to " .. invalid_utf8_log, vim.log.levels.WARN)
end

local guarded_buffers = {}

vim.api.nvim_create_autocmd("LspAttach", {
  group = vim.api.nvim_create_augroup("invalid-utf8-guard", { clear = true }),
  callback = function(ev)
    if guarded_buffers[ev.buf] then
      return
    end
    guarded_buffers[ev.buf] = true
    vim.api.nvim_buf_attach(ev.buf, false, {
      on_lines = function(_, bufnr, _, first, _, new_last)
        for index, line in ipairs(vim.api.nvim_buf_get_lines(bufnr, first, new_last, false)) do
          if line:find("[\128-\255]") and not is_valid_utf8(line) then
            local lnum = first + index
            -- on_lines runs under textlock, so notifying and file I/O must wait.
            vim.schedule(function()
              report_invalid_utf8(bufnr, lnum, line)
            end)
            return
          end
        end
      end,
      on_detach = function(_, bufnr)
        guarded_buffers[bufnr] = nil
      end,
    })
  end,
})

require("lazydev").setup()

require("mason").setup()
-- nvim-jdtls starts jdtls below.
require("mason-lspconfig").setup({
  ensure_installed = { "tailwindcss", "lua_ls", "jsonls", "cssls", "html", "pyright", "ruff", "bashls", "yamlls", "jdtls", "lemminx", "marksman" },
  automatic_enable = { exclude = { "jdtls" } },
})

-- jdtls's launcher accepts Java 21, but its bundled Eclipse plugins require 25.
local java25_home = vim.trim(vim.fn.system({ "/usr/libexec/java_home", "-v", "25" }))

-- mason-lspconfig only knows LSP servers, so ensure_installed can't cover these.
local mason_registry = require("mason-registry")
local mason_packages = {
  ["vscode-spring-boot-tools"] = "Spring Boot LS installed, restart Neovim to enable it",
  ["palantir-java-format"] = "palantir-java-format installed",
}
for name, installed_message in pairs(mason_packages) do
  if not mason_registry.is_installed(name) then
    mason_registry.refresh(function()
      mason_registry.get_package(name):install():once("closed", vim.schedule_wrap(function()
        vim.notify(installed_message)
      end))
    end)
  end
end

local jdtls_root_markers = {
  { "mvnw", "gradlew", "settings.gradle", "settings.gradle.kts", ".git" },
  { "build.xml", "pom.xml", "build.gradle", "build.gradle.kts" },
}

vim.api.nvim_create_autocmd("FileType", {
  group = vim.api.nvim_create_augroup("jdtls-start", { clear = true }),
  pattern = "java",
  callback = function(ev)
    local root_dir = vim.fs.root(ev.buf, jdtls_root_markers)
    if not root_dir then
      return
    end
    local data_dir = vim.fs.joinpath(vim.fn.stdpath("cache"), "jdtls/workspace", vim.fs.basename(root_dir))
    local lombok = vim.fs.joinpath(vim.fn.stdpath("data"), "mason/share/jdtls/lombok.jar")
    require("jdtls").start_or_attach({
      cmd = { "jdtls", "-data", data_dir, "--jvm-arg=-javaagent:" .. lombok },
      cmd_env = { JAVA_HOME = java25_home },
      root_dir = root_dir,
      init_options = { bundles = require("spring_boot").java_extensions() },
      settings = {
        java = {
          -- The default "interactive" asks through a prompt Neovim never shows, so pom.xml changes were never applied.
          configuration = { updateBuildConfiguration = "automatic" },
          settings = { url = vim.fs.joinpath(vim.fn.stdpath("config"), "jdtls.prefs") },
          maven = { downloadSources = true },
          completion = { postfix = { enabled = false } },
          signatureHelp = { enabled = true },
          inlayHints = {
            parameterNames = { enabled = "all" },
            variableTypes = { enabled = true },
            parameterTypes = { enabled = true },
          },
        },
      },
    }, nil, { bufnr = ev.buf })
  end,
})

require("spring_boot").setup({
  java_cmd = vim.fs.joinpath(java25_home, "bin/java"),
  jvm_args = { "-Dspring.main.web-application-type=NONE" },
})
-- nvim-jdtls's handler answers nil for commands without a result, which Neovim 0.13 rejects;
-- spring-boot.nvim's handler sends vim.NIL instead.
vim.lsp.handlers["workspace/executeClientCommand"] = require("spring_boot").execute_client_command

vim.api.nvim_create_user_command("JavaUpdateProject", function()
  local bufnr = vim.api.nvim_get_current_buf()
  local client = vim.lsp.get_clients({ bufnr = bufnr, name = "jdtls" })[1]
  local root = vim.fs.root(bufnr, { "mvnw" })
  if not client or not root then
    vim.notify("JavaUpdateProject: no jdtls client or mvnw for this buffer", vim.log.levels.WARN)
    return
  end
  vim.notify("Resolving Maven dependencies…")
  -- Backend repos commit mvnw without the executable bit, so run it through sh.
  vim.system(
    { "sh", "mvnw", "-U", "-q", "dependency:resolve" },
    { cwd = root, text = true },
    vim.schedule_wrap(function(result)
      if result.code ~= 0 then
        local output = vim.trim(result.stdout .. result.stderr)
        vim.notify("Maven dependency resolve failed:\n" .. output:sub(-2000), vim.log.levels.ERROR)
        return
      end
      if not vim.api.nvim_buf_is_valid(bufnr) then
        return
      end
      -- nvim-jdtls targets the current buffer, which may have changed while Maven ran.
      vim.api.nvim_buf_call(bufnr, function()
        require("jdtls").update_projects_config({ select_mode = "all" })
      end)
      vim.notify("Maven dependencies updated, jdtls is reloading the project")
    end)
  )
end, { desc = "Update Maven dependencies and reload the jdtls project" })

-- Pyright ignores an inactive .venv and falls back to `python3` on PATH.
-- Mutate settings in place: the client already holds this table when before_init runs.
vim.lsp.config("pyright", {
  before_init = function(_, config)
    local venv_python = config.root_dir and vim.fs.joinpath(config.root_dir, ".venv/bin/python")
    if venv_python and vim.uv.fs_stat(venv_python) then
      local python = config.settings.python
      config.settings.python = vim.tbl_extend("force", type(python) == "table" and python or {}, { pythonPath = venv_python })
    end
  end,
})

vim.lsp.config("tsc", {
  on_init = function(client)
    -- TS7 handles folder renames but advertises only file-extension filters.
    local workspace = client.server_capabilities.workspace
    local operations = workspace and workspace.fileOperations
    local rename = operations and operations.willRename
    if rename then
      table.insert(rename.filters, { scheme = "file", pattern = { glob = "**/*", matches = "folder" } })
    end
  end,
})
vim.lsp.enable("tsc")

vim.lsp.enable("biome")

-- workspace_required stops oxlint from starting when root_dir finds no config.
-- Oxlint honors run = "onSave" only in push mode, which it uses only when the client lacks
-- workspace diagnostics support (oxc-project/oxc#31566).
local oxlint_before_init = vim.lsp.config.oxlint.before_init
vim.lsp.config("oxlint", {
  workspace_required = true,
  settings = { run = "onSave" },
  before_init = function(init_params, config)
    if oxlint_before_init then
      oxlint_before_init(init_params, config)
    end
    init_params.capabilities = vim.deepcopy(init_params.capabilities)
    init_params.capabilities.workspace.diagnostics = nil
  end,
})
vim.lsp.enable("oxlint")

vim.lsp.config("ast_grep", {
  cmd = function(dispatchers, config)
    local local_cmd = config.root_dir and vim.fs.joinpath(config.root_dir, "node_modules/.bin/ast-grep")
    local cmd = local_cmd and vim.fn.executable(local_cmd) == 1 and local_cmd or "ast-grep"
    return vim.lsp.rpc.start({ cmd, "lsp" }, dispatchers)
  end,
})
vim.lsp.enable("ast_grep")

vim.keymap.set("n", "<leader>cl", function()
  local names = vim.tbl_map(function(client)
    return client.name
  end, vim.lsp.get_clients({ bufnr = 0 }))
  vim.notify(#names > 0 and table.concat(names, ", ") or "No LSP attached", vim.log.levels.INFO)
end, { desc = "Show attached LSP clients" })
vim.keymap.set("n", "<leader>cL", "<cmd>checkhealth vim.lsp<cr>", { desc = "LSP health report" })
vim.keymap.set("n", "<leader>ci", function()
  local enabled = not vim.lsp.inlay_hint.is_enabled()
  vim.lsp.inlay_hint.enable(enabled)
  vim.notify(("Inlay hints %s"):format(enabled and "on" or "off"))
end, { desc = "Toggle inlay hints" })

local references_origin = ""

local trouble = require("trouble")
trouble.setup({
  focus = true,
  keys = {
    ["<cr>"] = {
      action = function(view, ctx)
        if ctx.item then
          view:jump(ctx.item)
          view:close()
        elseif ctx.node then
          view:fold(ctx.node)
        end
      end,
      desc = "Jump and close",
    },
  },
  modes = {
    -- trouble_lsp() prints its own warning; auto_refresh would follow the cursor to other symbols.
    lsp_definitions = { auto_refresh = false, warn_no_results = false },
    lsp_references = {
      auto_refresh = false,
      warn_no_results = false,
      sort = { { buf = 0 }, "filename", "pos", "text" },
      formatters = {
        filename = function(ctx)
          local filename = ctx.item.filename
          return {
            text = vim.fn.fnamemodify(filename, ":p:~:."),
            hl = filename == references_origin and "Special" or nil,
          }
        end,
      },
    },
  },
})

-- Trouble's own no-results warning takes two lines and triggers a hit-enter prompt.
local function trouble_lsp(mode, empty_msg)
  local view = trouble.open(mode)
  if view then
    view.first_update:next(function()
      if view:count() == 0 then
        vim.notify(empty_msg, vim.log.levels.WARN)
      end
    end)
  end
  return view
end

local function source_action(kind)
  return function()
    vim.lsp.buf.code_action({ apply = true, context = { only = { kind }, diagnostics = {} } })
  end
end

vim.api.nvim_create_autocmd("LspAttach", {
  group = vim.api.nvim_create_augroup("lsp-attach", { clear = true }),
  callback = function(ev)
    vim.keymap.set("n", "gd", function()
      trouble_lsp("lsp_definitions", "No definition found")
    end, { buffer = ev.buf, desc = "Go to definition" })
    vim.keymap.set("n", "grr", function()
      if trouble.is_open("lsp_references") then
        trouble.close("lsp_references")
        return
      end
      references_origin = vim.fs.normalize(vim.api.nvim_buf_get_name(0))
      local view = trouble_lsp("lsp_references", "No references found")
      if view then
        -- Level 1 keeps the "References" header open and folds each file.
        view:wait(function()
          view:fold_level({ level = 1 })
        end)
      end
    end, { buffer = ev.buf, desc = "References" })
    vim.keymap.set("n", "gO", "<cmd>FzfLua lsp_document_symbols<cr>", { buffer = ev.buf, desc = "Document symbols" })
    vim.keymap.set(
      "n",
      "<leader>fs",
      "<cmd>FzfLua lsp_live_workspace_symbols<cr>",
      { buffer = ev.buf, desc = "Workspace symbols" }
    )
    vim.keymap.set(
      "n",
      "<leader>cu",
      source_action("source.removeUnusedImports"),
      { buffer = ev.buf, desc = "Remove unused imports" }
    )

    local client = vim.lsp.get_client_by_id(ev.data.client_id)

    if client and client:supports_method("textDocument/documentHighlight", ev.buf) then
      local group = vim.api.nvim_create_augroup("lsp-document-highlight", { clear = false })
      vim.api.nvim_clear_autocmds({ group = group, buffer = ev.buf })
      vim.api.nvim_create_autocmd({ "CursorHold", "CursorHoldI" }, {
        group = group,
        buffer = ev.buf,
        callback = vim.lsp.buf.document_highlight,
      })
      vim.api.nvim_create_autocmd({ "CursorMoved", "CursorMovedI" }, {
        group = group,
        buffer = ev.buf,
        callback = vim.lsp.buf.clear_references,
      })
    end
  end,
})

vim.api.nvim_create_autocmd("LspDetach", {
  group = vim.api.nvim_create_augroup("lsp-detach", { clear = true }),
  callback = function(ev)
    -- The detaching client is still listed while LspDetach runs.
    for _, other in ipairs(vim.lsp.get_clients({ bufnr = ev.buf, method = "textDocument/documentHighlight" })) do
      if other.id ~= ev.data.client_id then
        return
      end
    end
    vim.lsp.util.buf_clear_references(ev.buf)
    pcall(vim.api.nvim_clear_autocmds, { group = "lsp-document-highlight", buffer = ev.buf })
  end,
})
