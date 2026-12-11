vim.pack.add({
  "https://github.com/lewis6991/gitsigns.nvim",
  "https://github.com/esmuellert/codediff.nvim",
})

require("gitsigns").setup({
  on_attach = function(bufnr)
    local gitsigns = require("gitsigns")

    vim.keymap.set("n", "]c", function()
      if vim.wo.diff then
        vim.cmd.normal({ "]c", bang = true })
      else
        gitsigns.nav_hunk("next", { target = "all" })
      end
    end, { buffer = bufnr, desc = "Next git hunk" })
    vim.keymap.set("n", "[c", function()
      if vim.wo.diff then
        vim.cmd.normal({ "[c", bang = true })
      else
        gitsigns.nav_hunk("prev", { target = "all" })
      end
    end, { buffer = bufnr, desc = "Previous git hunk" })

    vim.keymap.set("n", "<leader>gp", gitsigns.preview_hunk, { buffer = bufnr, desc = "Preview git hunk" })
    vim.keymap.set("n", "<leader>gr", gitsigns.reset_hunk, { buffer = bufnr, desc = "Reset git hunk" })
    vim.keymap.set("x", "<leader>gr", function()
      gitsigns.reset_hunk({ vim.fn.line("."), vim.fn.line("v") })
    end, { buffer = bufnr, desc = "Reset selected lines" })
    vim.keymap.set("n", "<leader>gR", gitsigns.reset_buffer, { buffer = bufnr, desc = "Reset git buffer" })
    vim.keymap.set("n", "<leader>gb", function()
      gitsigns.blame_line({ full = true })
    end, { buffer = bufnr, desc = "Blame line" })
  end,
})

require("codediff").setup({
  history = { height = 6 },
  keymaps = {
    view = { toggle_explorer = "<leader>e", close_on_open_in_prev_tab = true },
  },
})
vim.api.nvim_create_autocmd("User", {
  pattern = "CodeDiffOpen",
  callback = function(event)
    local mode = event.data.mode
    if mode ~= "history" and mode ~= "explorer" then
      return
    end
    local tabpage = event.data.tabpage
    -- codediff's built-in toggle never focuses the panel and has no history-mode binding, so drive its internal ui modules directly.
    require("codediff").set_keymap(tabpage, "n", "<leader>e", function()
      local panel = require("codediff.ui.lifecycle").get_panel_view(tabpage)
      require("codediff.ui." .. mode).toggle_visibility(panel)
      if not panel.is_hidden then
        vim.api.nvim_set_current_win(panel.winid)
      end
    end, { desc = "Toggle " .. mode .. " panel" })
  end,
})
vim.keymap.set("n", "<leader>gd", "<cmd>CodeDiff --inline<cr>", { desc = "Open git diff view" })
vim.keymap.set("n", "<leader>gh", "<cmd>CodeDiff history %<cr>", { desc = "Current file git history" })
vim.keymap.set("n", "<leader>gH", "<cmd>CodeDiff history<cr>", { desc = "Repository git history" })
