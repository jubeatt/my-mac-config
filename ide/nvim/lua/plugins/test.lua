vim.pack.add({ "https://github.com/vim-test/vim-test" })

-- vim-test's toggleterm strategy sends to the last toggled terminal, which could be a running
-- dev server, so pin test runs to terminal 99.
vim.g["test#custom_strategies"] = {
  toggleterm_test = function(cmd)
    local previous = require("toggleterm.terminal").get(99, true)
    if previous then
      -- The old shell exits after the new terminal opens, and closing it then steals the focus.
      previous.close_on_exit = false
      previous:shutdown()
    end
    require("toggleterm").exec(cmd, 99, nil, vim.fn.getcwd(), nil, "test", false)
    -- toggleterm schedules its own startinsert, so stopinsert has to be queued after it.
    vim.schedule(function()
      vim.cmd.stopinsert()
    end)
  end,
}
vim.g["test#strategy"] = "toggleterm_test"
-- vim-test looks for mvnw through 'path', which nvim-jdtls replaces with the source folders,
-- and backend repos commit mvnw without the executable bit.
vim.g["test#custom_transformations"] = {
  maven_wrapper = function(cmd)
    if not vim.uv.fs_stat("mvnw") then
      return cmd
    end
    return (cmd:gsub("^%.?/?mvnw? ", "sh mvnw ", 1))
  end,
}
vim.g["test#transformation"] = "maven_wrapper"
-- Autoloading stops at vim-test's own java.vim, so after/autoload/test/java.vim needs an explicit load.
vim.cmd.runtime({ "autoload/test/java.vim", bang = true })
-- Playwright claims every *.test / *.spec file once @playwright/test is in package.json.
vim.g["test#javascript#playwright#file_pattern"] = [[\v(^|/)(e2e|playwright)/.*(spec|test)\.(js|jsx|ts|tsx)$]]
-- Also match it.each / test.each titles on `])('...'` or on their own line, cut before the first
-- placeholder so -t runs every row. The autoload file assigns the patterns, so load it first.
vim.cmd.runtime("autoload/test/javascript.vim")
local js_test_patterns = vim.g["test#javascript#patterns"]
table.insert(js_test_patterns.test, 1, [[\v^\s*%(\]\)\s*\(\s*)?(['"`])\zs[^%'"`]+\ze%(\%[sdifjoO#%]|\$\w)]])
vim.g["test#javascript#patterns"] = js_test_patterns
vim.keymap.set("n", "<leader>tt", "<cmd>TestNearest<cr>", { desc = "Run nearest test" })
vim.keymap.set("n", "<leader>tf", "<cmd>TestFile<cr>", { desc = "Run tests in file" })
vim.keymap.set("n", "<leader>tl", "<cmd>TestLast<cr>", { desc = "Rerun last test" })
vim.keymap.set("n", "<leader>th", "<cmd>TestNearest --headed<cr>", { desc = "Run nearest e2e test headed" })
vim.keymap.set("n", "<leader>tu", "<cmd>TestFile --ui<cr>", { desc = "Open e2e file in Playwright UI" })
